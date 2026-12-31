import {readFileSync} from 'node:fs';
import {z} from 'zod';
export const history=[];

const version=z.string().regex(/^\d+\.\d+\.\d+$/);
const sha=z.string().regex(/^[a-f0-9]{40}$/);
const line=z.string().min(1).max(560).regex(/^[^\x00-\x1f\x7f\u2028\u2029]+$/);
const envelope=z.object({
  schema_version:z.literal(1),repository:z.literal('PinedaTec-EU/inframap.app'),
  environment:line,commit:sha,version,
  changes:z.array(z.object({number:z.number().int().positive().safe(),title:line,
    version,merge_commit:sha,summary:line.optional()}).strict()).max(200)
}).strict();

export function compareVersions(a,b){
  const right=b.split('.').map(Number);
  return a.split('.').reduce((result,n,i)=>result||Number(n)-right[i],0);
}

export function catalogue(runtime,batch){
  if(!batch)return history;
  const doc=envelope.parse(batch);
  if(doc.version!==runtime)throw Error('Release batch version mismatch');
  const seen=new Set();
  let last='0.0.0';
  for(const item of doc.changes){
    if(seen.has(item.number)||compareVersions(item.version,last)<0||compareVersions(item.version,runtime)>0)
      throw Error('Invalid release batch order');
    seen.add(item.number);
    last=item.version;
  }
  return doc.changes.map(({number,title,summary,version})=>({number,title,summary,version}));
}

export function loadCatalogue(runtime,path){
  if(!path)return history;
  const data=readFileSync(path);
  if(data.length>700000)throw Error('Oversized release batch');
  return catalogue(runtime,JSON.parse(data.toString('utf8')));
}
