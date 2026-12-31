import {createPublicKey,verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {z} from 'zod';

import {infrastructure as repository} from './ownership.mjs';
const keyFile=process.env.PORTAL_HARDWARE_PUBLIC_KEY_FILE;
const publisher=keyFile ? createPublicKey(readFileSync(keyFile)) : undefined;
const path=process.env.PORTAL_HARDWARE_SOURCE_PATH ?? 'hardware.yaml';
const label=z.string().trim().min(1).max(180).regex(/^[^\x00-\x1f\x7f]+$/);
const count=z.number().int().positive().max(65536);
const observation=z.object({
  observedAt:z.string().datetime({precision:3}),
  cpu:label,cores:count,threads:count,memory:label,documentedMemory:label.optional(),
  gpus:z.array(label).max(32),disks:z.array(label).min(1).max(64)
}).strict().refine(h=>h.cores<=h.threads && Date.parse(h.observedAt)<=Date.now()+60000);

const publication=z.object({
  schemaVersion:z.literal(1),repository:z.literal(repository),path:z.literal(path),
  commit:z.string().regex(/^[a-f0-9]{40}$/),publishedAt:z.string().datetime({precision:3}),
  hosts:z.record(z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),observation)
}).strict();

async function decode(request,key){
  if(request.method!=='PUT') return 405;
  if(request.headers['content-type']!=='application/json') return 415;
  const signature=request.headers['x-hardware-signature'];
  if(!/^[A-Za-z0-9+/]{86}==$/.test(signature??'')) return 401;
  const chunks=[];
  let size=0;
  for await(const chunk of request){
    size+=chunk.length;
    if(size>131072) return 413;
    chunks.push(chunk);
  }
  const body=Buffer.concat(chunks);
  if(!verify(null,body,key,Buffer.from(signature,'base64'))) return 401;
  try {return publication.parse(JSON.parse(body.toString()));}
  catch {return 400;}
}

export function hardwareStore(storage,inventory,key=publisher){
  function restore(target){
    const state=storage.get('hardware');
    if(!state) return;
    target.hardwareRevision=state.revision;
    for(const host of target.hosts){
      const latest=state.reports[host.id];
      if(!latest) continue;
      host.hardware=state.commit ? {...latest,initialMemory:latest.documentedMemory,
        source:repository+' · '+path+' · '+state.commit.slice(0,8)}
        : {...latest,source:'Última lectura local · pendiente de publicación compartida'};
    }
  }
  restore(inventory);

  async function publish(request){
    if (!key || !repository) return 404;
    const data=await decode(request,key);
    if(typeof data==='number') return data;
    const {hosts,commit,publishedAt}=data;
    const age=Date.now()-Date.parse(publishedAt);
    const previous=storage.get('hardware');
    if(age < -60000 || age>600000 || publishedAt<=previous?.publishedAt) return 409;
    if(!inventory.hosts.length || inventory.hosts.some(h=>!Object.hasOwn(hosts,h.id)) ||
       Object.keys(hosts).length!==inventory.hosts.length) return 422;
    if(previous?.commit){
      for(const [id,report] of Object.entries(hosts)){
        if(report.observedAt<previous.reports[id]?.observedAt) return 409;
      }
    }
    storage.transaction(()=>{
      storage.set('hardware',{revision:(previous?.revision??0)+1,reports:hosts,commit,publishedAt});
      storage.audit({actor:repository,kind:'Sistema',channel:'API',action:'Actualizó hardware',resource:path,commit});
    });
    restore(inventory);
    return 200;
  }
  function receipt(){
    const state=storage.get('hardware');
    return {commit:state.commit,hosts:Object.keys(state.reports).length};
  }
  return {restore,publish,receipt};
}
