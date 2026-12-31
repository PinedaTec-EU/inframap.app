import {snapshot,changes} from './slackInventory.mjs';
import {releaseMessages,auditMessage,inventoryMessages,trialMessage} from './slackMessages.mjs';
import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {z} from 'zod';

const families={releases:true,inventory:true,deployments:true,proposals:true};
const familySchema=z.object(Object.fromEntries(Object.keys(families).map(k=>[k,z.boolean()]))).strict();
const settings=z.object({
  families:familySchema.optional(),
  proof:z.string().length(64).optional(),
  enabled:z.boolean(),
  channel:z.string().regex(/^(?:[CG][A-Z0-9]{7,31})?$/),
  token:z.string().max(512).regex(/^xoxb-[A-Za-z0-9-]+$/).nullable().optional()
}).strict();

export function slackDefaults(directory){
  const read=name=>directory?readFileSync(directory+'/'+name,'utf8').trim():'';
  return {channel:read('slack-channel'),token:read('slack-token'),key:read('slack-key')};
}

function seal(token,key){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  return Buffer.concat([iv,cipher.update(token),cipher.final(),cipher.getAuthTag()]).toString('base64');
}

function unseal(value,key){
  const bytes=Buffer.from(value,'base64');
  const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString();
}

export function createSlack(storage,defaults,send=fetch,interval=1050){
  const key=/^[a-f0-9]{64}$/i.test(defaults.key)?Buffer.from(defaults.key,'hex'):null;
  // Only transient, session-bound digests survive the delivery request.
  const proofKey=randomBytes(32);
  const digest=value=>createHmac('sha256',proofKey).update(value).digest('hex');
  const trials=new Map();
  const current=()=>({families,...(storage.get('slack')??{enabled:true,channel:''})});
  function resolve(config){
    let token=defaults.token;
    if(config.secret){
      try{token=unseal(config.secret,key);}catch{token='';}
    }
    return {token,channel:config.channel||defaults.channel};
  }
  function view(){
    const config=current();
    const {channel,token}=resolve(config);
    return {families:config.families,enabled:config.enabled,channel:config.channel,defaultChannel:defaults.channel,
      customToken:!!config.secret,hasToken:!!token,canReplace:!!key,ready:!!(channel&&token)};
  }
  async function post(config,message){
    const {channel,token}=resolve(config);
    if(!token||!channel)return false;
    try{
      const response=await send('https://slack.com/api/chat.postMessage',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json; charset=utf-8'},
        body:JSON.stringify({channel,...message,
          mrkdwn:false,parse:'none',unfurl_links:false,unfurl_media:false})
      });
      if(!response.ok)return false;
      const result=await response.json();
      return result.ok===true?result:false;
    }catch{return false;}
  }
  let pending=Promise.resolve(), queued=0;
  // Associate confirmations with recent inventory announcements only in this channel.
  const threads=new Map();
  const keyFor=(id,version)=>JSON.stringify([id,version]);
  function notify(family,messages,keys=[],replyTo){
    const config=current();
    if(!messages.length||!config.enabled||!config.families[family]||!view().ready)return;
    const batch=messages.slice(0,250-queued);
    if(batch.length<messages.length)console.warn('Infra Map: Slack queue full');
    if(!batch.length)return;
    queued+=batch.length;
    pending=pending.then(async()=>{
      const previous=threads.get(replyTo);
      let parent=previous?.channel===resolve(config).channel&&previous.until>Date.now()?previous.ts:null;
      for(const message of batch){
        const latest=current();
        if(!latest.enabled||!latest.families[family]||latest.channel!==config.channel||latest.secret!==config.secret)return;
        const result=await post(config,parent?{...message,thread_ts:parent}:message);
        if(!result)console.warn('Infra Map: Slack delivery failed');
        if(!parent&&result.ts){
          parent=result.ts;
          for(const id of keys){
            threads.set(id,{channel:resolve(config).channel,ts:parent,until:Date.now()+600000});
            if(threads.size>500)threads.delete(threads.keys().next().value);
          }
        }
        await new Promise(done=>setTimeout(done,interval));
      }
    }).catch(()=>console.warn('Infra Map: notification failed')).finally(()=>queued-=batch.length);
  }
  function inventoryChanged(inventory,version){
    const services=snapshot(inventory);
    let old;
    storage.transaction(()=>{
      old=storage.get('slackInventory');
      storage.set('slackInventory',{schema:2,services,version:version||old?.version});
    });
    if(!old)return;
    notify('releases',releaseMessages(old.version,version,process.env.HOSTNAME,defaults.releaseNotes));
    const delta=changes(old,services);
    const keys=delta.filter(({s,op,before})=>s.kind==='Servicio'&&op!==2&&s.version&&before?.version!==s.version)
      .map(({id,s})=>keyFor(id,s.version));
    notify('inventory',inventoryMessages(delta),keys);
  }
  return {view,inventoryChanged,
    event(e){
      if(e.result && e.result!=='Correcto')return;
      const message=auditMessage(e);
      if(!message)return;
      if(e.action==='Confirmación de despliegue')notify('deployments',[message],[],keyFor(e.instance||e.resource,e.to));
      else notify('proposals',[message]);
    },
    async update(input,test,actor,cookie=''){
      const session=digest(cookie);
      const previous=trials.get(session);
      trials.delete(session);
      const parsed=settings.safeParse(input);
      if(!parsed.success)return null;
      const {enabled,channel,token,proof,families=current().families}=parsed.data;
      const fingerprint=digest(JSON.stringify([enabled,channel,families,token??null,token===undefined,current()]));
      const config={...current(),enabled,channel,families};
      if(token===null)delete config.secret;
      if(token){
        if(!key)return null;
        config.secret=seal(token,key);
      }
      if(test){
        // Supersede an earlier test even if its HTTP response arrives last.
        if(trials.size>=8)trials.delete(trials.keys().next().value);
        const trial={fingerprint};
        trials.set(session,trial);
        const ok=await post(config,trialMessage());
        if(trials.get(session)!==trial)return {ok:false};
        if(!ok){
          trials.delete(session);
          return {ok:false};
        }
        trial.proof=randomBytes(32).toString('hex');
        return {ok:true,proof:trial.proof};
      }
      if(!proof||previous?.proof!==proof||previous.fingerprint!==fingerprint)
        return {error:'Send a successful test with these settings before saving.'};
      trials.clear();
      storage.transaction(()=>{
        storage.set('slack',config);
        threads.clear();
        storage.audit({...actor,action:'Guardó preferencias',resource:'Slack'});
      });
      return view();
    }
  };
}
