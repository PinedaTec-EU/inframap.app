import {category,categoryLabels} from './categories.mjs';
import {z} from 'zod';

import {infrastructure as owner} from './ownership.mjs';
const schema=z.object({
  revision:z.number().int().safe().nonnegative(),
  commit:z.string().regex(/^[0-9a-f]{40}$/),
  categories:z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),z.enum(Object.keys(categoryLabels)))
}).strict();

export function classification(storage,inventory) {
  const state=()=>storage.get('categories')??{revision:0,values:{}};
  function apply(snapshot) {
    const {revision,values}=state();
    snapshot.categoryRevision=revision;
    for(const service of snapshot.services) {
      if(service.id.startsWith(owner+':') && Object.hasOwn(values,service.id)) service.category=values[service.id];
    }
  }
  apply(inventory);
  function update(input,run) {
    const parsed=schema.safeParse(input);
    if(!parsed.success) return 400;
    const {revision,commit,categories}=parsed.data;
    const current=state();
    if(revision!==current.revision) return 409;
    const pending=new Set(Object.keys(categories));
    if(!pending.size) return 400;
    const updates=[];
    for(const service of inventory.services) {
      const prefix=owner+':'+service.host+':module.';
      if(!service.id.startsWith(prefix)) continue;
      const key=service.id.slice(prefix.length);
      if(!Object.hasOwn(categories,key)) continue;
      pending.delete(key);
      const to=categories[key];
      if(service.category===to) continue;
      current.values[service.id]=to;
      updates.push({resource:service.name+' · '+service.host,instance:service.id,from:category(service),to});
    }
    if(pending.size) return 422;
    if(!updates.length) return 200;
    storage.transaction(()=>{
      storage.set('categories',{...current,revision:revision+1});
      for(const change of updates) storage.audit({...change,repository:owner,repositorySource:'resource',action:'Actualizó categoría',actor:'Publicador CI',
        kind:'Sistema',channel:'API',revision:revision+1,commit,run});
    });
    apply(inventory);
    return 200;
  }
  return {apply,update};
}
