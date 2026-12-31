import {category,categoryLabels} from './categories.mjs';

// Keep only display fields. Source commits and observation timestamps are not changes.
function list(items){
  return Array.isArray(items)?[...items].sort().join(', '):undefined;
}
function resource(kind,item,fields={}){
  return {kind,name:item.name,host:item.host,version:item.version,repo:item.source?.repository,
    fields:Object.fromEntries(Object.entries(fields).filter(([,v])=>v!==undefined&&v!==null&&v!==''))};
}
export function snapshot(inventory){
  const entries=[];
  for(const s of inventory.services){
    entries.push([s.id,resource('Servicio',s,{
      'Categoría':categoryLabels[category(s)],Puerto:s.port,Estado:s.state,Requisitos:list(s.requirements)
    })]);
  }
  for(const h of inventory.hosts??[]){
    const hw=h.hardware??{};
    entries.push(['Servidor:'+h.id,resource('Servidor',{...h,host:h.id,version:h.runtime},{
      Sistema:h.os,CPU:hw.cpu,Núcleos:hw.cores,Hilos:hw.threads,Memoria:hw.memory,
      GPU:list(hw.gpus),Discos:list(hw.disks)
    })]);
    for(const c of h.observability??[]){
      entries.push(['Componente:'+h.id+':'+(c.id||c.name),resource('Componente',{...c,host:h.id},{Puerto:c.port,Estado:c.state})]);
    }
  }
  const names=new Map(inventory.services.map(s=>[s.id,s.name+' ('+s.host+')']));
  const name=id=>names.get(id)??id;
  function links(kind,repo,items){
    const groups=new Map();
    for(const link of items){
      const id=JSON.stringify([kind,repo,link.id??[link.from,link.to,link.hostname]]);
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(link);
    }
    for(const [id,group] of groups){
      const first=group[0];
      const paths=group.map(l=>[l.via&&name(l.via),l.protocol,l.port].filter(Boolean).join(' · '));
      entries.push([id,resource(kind,{name:name(first.from)+' → '+name(first.to),source:{repository:repo}},
        {Dominio:first.hostname,Trayecto:list(paths)})]);
    }
  }
  for(const repo of inventory.repositories??[])links('Conexión',repo.name,repo.edges??[]);
  links('Ruta',undefined,inventory.routes??[]);
  return Object.fromEntries(entries);
}

export function changes(old,services){
  const result=[];
  const legacy=old.schema!==2;
  for(const [id,s] of Object.entries(services)){
    const before=Object.hasOwn(old.services,id)?old.services[id]:null;
    if(!before){
      if(legacy&&['Ruta','Conexión'].includes(s.kind))continue;
      result.push({id,s,op:0});
    }else if(before.version!==s.version||before.host!==s.host||before.name!==s.name||
      (!legacy&&JSON.stringify(before.fields)!==JSON.stringify(s.fields))){
      result.push({id,s,op:1,before:legacy?{...before,fields:s.fields}:before});
    }
  }
  for(const [id,s] of Object.entries(old.services)){
    if(!Object.hasOwn(services,id)){
      const kind=id.startsWith('Servidor:')?'Servidor':id.startsWith('Componente:')?'Componente':'Servicio';
      result.push({id,s:{kind,...s},op:2});
    }
  }
  return result;
}
