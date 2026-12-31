import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {randomBytes} from 'node:crypto';
import {makeVerifier,portalSession} from '../server/session.mjs';
import {manifestStore} from '../server/manifests.mjs';

function temporary(t){
  const dir=mkdtempSync(join(tmpdir(),'map-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('rate limits isolate peers, ignore spoofed headers and expire',async t=>{
  const file=join(temporary(t),'hash');
  const password=randomBytes(32).toString('hex');
  writeFileSync(file,await makeVerifier(password));
  const origin='https://example.invalid';
  let time=0;
  const authorize=await portalSession({file,origin,account:'demo',now:()=>time,trustedProxies:'192.0.2.3'});
  function login(remoteAddress,attempt,client){
    const req=Readable.from([Buffer.from(JSON.stringify({username:'demo',password:attempt}))]);
    Object.assign(req,{method:'POST',url:'/api/session',socket:{remoteAddress},
      headers:{origin,'content-type':'application/json','x-real-ip':client}});
    return authorize(req,{setHeader(){}},(_,status)=>status);
  }
  for(let i=0;i<5;i++) assert.equal(await login('192.0.2.1','invalid','198.51.100.'+i),401);
  assert.equal(await login('192.0.2.1',password,'198.51.100.8'),429);
  assert.equal(await login('192.0.2.2',password),200);
  assert.equal(await login('192.0.2.3',password,'192.0.2.1'),429);
  assert.equal(await login('192.0.2.3',password,'192.0.2.4'),200);
  time+=60001;
  assert.equal(await login('192.0.2.1',password),200);
});

test('withdrawing a route endpoint or intermediate leaves the stored revision intact',async t=>{
  const dir=temporary(t);
  const base={hosts:[{id:'north'}],services:[{id:'gateway',host:'north'}],
    generatedAt:new Date().toISOString(),repositories:[],routes:[]};
  const storage=new Map();
  const owner='example/shop';
  const commit='a'.repeat(40);
  const api=owner+':north:api';
  const save=await manifestStore(storage,structuredClone(base),dir);
  const publish=JSON.stringify({schemaVersion:1,revision:1,deployments:[
    {service:'api',host:'north',version:'1',requirements:[],connections:[]}
  ]});
  assert.equal(await save(owner,publish,commit),200);
  for(const key of ['from','to','via']){
    const seed={...structuredClone(base),routes:[{from:'gateway',to:'gateway',[key]:api}]};
    const live=structuredClone(seed);
    const replace=await manifestStore(storage,live,dir);
    assert.equal(await replace(owner,JSON.stringify({schemaVersion:1,revision:2,deployments:[]}),commit),422);
    assert.equal(live.services.length,2);
    const restored=structuredClone(seed);
    await manifestStore(storage,restored,dir);
    assert.deepEqual(restored,live);
  }
});
