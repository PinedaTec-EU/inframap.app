import {isIP} from 'node:net';
import crypto, {randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {promisify} from 'node:util';

const lifetime = 8 * 60 * 60;
const derive = promisify(scrypt);
const settings = {N:131072, r:8, p:1, maxmem:192 * 1024 * 1024};

function passwordCheck(verifier) {
  // The default profile uses RustCrypto Argon2::default(). Accept only that cost profile and
  // canonical unpadded PHC encodings, before allocating any password work.
  if (/^[$]argon2id[$]v=19[$]m=19456,t=2,p=1[$][A-Za-z0-9+\/]{21}[AQgw][$][A-Za-z0-9+\/]{42}[AEIMQUYcgkosw048]$/.test(verifier)) {
    const [, , , , salt, tag] = verifier.split('$');
    const nonce = Buffer.from(salt,'base64');
    const expected = Buffer.from(tag,'base64');
    const argon2 = promisify(crypto.argon2);
    return async password => timingSafeEqual(expected,await argon2('argon2id',{
      message:Buffer.from(password,'utf8'), nonce, memory:19456, passes:2,
      parallelism:1, tagLength:32
    }));
  }
  // Existing local preview files are independent of production inputs.
  if (/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(verifier)) {
    const [,salt,key] = verifier.split(':');
    return async password => timingSafeEqual(Buffer.from(key,'hex'),
      await derive(password,Buffer.from(salt,'hex'),64,settings));
  }
  throw new Error('Invalid portal password hash');
}

export async function makeVerifier(password) {
  if (typeof password !== 'string' || password.length < 15 || password.length > 256)
    throw new Error('Usa una contraseña de 15 a 256 caracteres.');
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64, settings);
  return ['scrypt-v1', salt.toString('hex'), key.toString('hex')].join(':');
}

export async function portalSession({file, origin, account, now = Date.now, trustedProxies = process.env.PORTAL_TRUSTED_PROXY_IPS}) {
  if(typeof account!=='string' || !account.trim() || account!==account.trim() || account.length>128)
    throw new Error('Portal requires a valid PORTAL_SUPERADMIN_USERNAME');
  if (!file || !origin) throw new Error('Portal requires PORTAL_PASSWORD_HASH_FILE and PORTAL_ORIGIN');
  const url = new URL(origin);
  const secure = url.protocol === 'https:';
  if (url.origin !== origin || (!secure && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')))
    throw new Error('Use an exact HTTPS origin or the local loopback preview origin');
  const verifier = (await readFile(file,'utf8')).trim();
  const checkPassword = passwordCheck(verifier);
  const cookie = secure ? '__Host-inframap' : 'inframap-local';
  const sessions = new Map();
  const proxies = new Set(trustedProxies ? trustedProxies.split(',').map(ip=>ip.trim()) : []);
  if ([...proxies].some(ip=>!isIP(ip))) throw Error('Invalid trusted proxy address');
  const attempts = new Map();
  const verifying = new Set();
  function peer(request) {
    const address = request.socket.remoteAddress;
    const client = request.headers['x-real-ip'];
    return proxies.has(address) && typeof client==='string' && isIP(client) ? client : address;
  }

  function setCookie(response, id, age) {
    response.setHeader('Set-Cookie', cookie+'='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(secure?'; Secure':''));
  }
  async function login(request,response,reply) {
    if (request.headers['content-type'] !== 'application/json') return reply(415);
    const data = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 4096) return reply(413);
      data.push(chunk);
    }
    let payload;
    try { payload = JSON.parse(Buffer.concat(data).toString('utf8')); }
    catch { return reply(400); }
    const {username,password} = payload ?? {};
    if (typeof password !== 'string' || password.length > 256) return reply(400);
    const key = peer(request);
    const time = now();
    const recent = (attempts.get(key) ?? []).filter(at=>at>time-60000);
    if (recent.length>=5 || verifying.has(key) || verifying.size>=2) {
      response.setHeader('Retry-After',recent.length>=5?'60':'1');
      return reply(429);
    }
    // One account, bounded peer history and bounded concurrent password work.
    attempts.delete(key);
    if (attempts.size>=4096) attempts.delete(attempts.keys().next().value);
    attempts.set(key,[...recent,time]);
    verifying.add(key);
    try {
      if (!await checkPassword(password) || username !== account) return reply(401);
      attempts.delete(key);
      const id = randomBytes(32).toString('hex');
      for (const [token,end] of sessions) if (end <= now()) sessions.delete(token);
      if (sessions.size >= 8) sessions.delete(sessions.keys().next().value);
      sessions.set(id,now()+lifetime*1000);
      setCookie(response,id,lifetime);
      return reply(200,{username});
    } finally { verifying.delete(key); }
  }

  return async function authorize(request,response,respond) {
    const reply = (status,body={status})=>respond(response,status,body);
    const path = request.url.split('?')[0];
    const token = (request.headers.cookie ?? '').split(';').map(part=>part.trim())
      .find(part=>part.startsWith(cookie+'='))?.slice(cookie.length+1);
    if (!['GET','HEAD'].includes(request.method) && request.headers.origin !== origin) return reply(403);
    if (path === '/api/session' && request.method !== 'GET') {
      if (request.method === 'POST') return login(request,response,reply);
      if (request.method === 'DELETE') {
        if(sessions.has(token)&&sessions.get(token)>now()) response.validLogout=true;
        sessions.delete(token);
        setCookie(response,'',0);
        return reply(200);
      }
      return reply(405);
    }
    if (!sessions.has(token) || sessions.get(token)<=now()) {
      sessions.delete(token);
      return reply(401);
    }
    if (path === '/api/session') return reply(200,{username:account,expires: sessions.get(token)});
    return true;
  };
}
