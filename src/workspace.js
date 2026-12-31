import {category} from './mapPresentation.js';

export const layers = {
  application:'Aplicaciones', backend:'Backend', gateway:'Gateways',
  kubernetes:'Kubernetes', observability:'Observabilidad', infrastructure:'Infraestructura'
};

export function serviceLayers(service) {
  const name=service.name;
  if (/\bgateway\b/i.test(name.replace(/[_-]/g,' '))) return ['gateway'];
  const result=[];
  // A component may belong to more than one layer, regardless of its host runtime.
  if (/\bkube(?:rnetes)?\b|\bk8s\b|^cert[ -]manager\b|^traefik error page/i.test(name.replace(/_/g,' '))) result.push('kubernetes');
  if (category(service)==='observability') result.push('observability');
  return result.length ? result : [category(service)];
}

// A repository owns publication, but can ship independent applications.
// Match immutable service slugs across hosts, never editable display names.
export function instances(snapshot) {
  const apps=new Map();
  for (const repo of snapshot.repositories) {
    const overrides=snapshot.applicationGroups?.[repo.name];
    for (const id of repo.cards) {
      const product=overrides?.[id.split(':').at(-1)];
      apps.set(id,product ? repo.name+'/'+product : repo.displayName??repo.name);
    }
  }
  return snapshot.services.map(service=>({...service,app:apps.get(service.id)}));
}

export function projected(services,changes) {
  const latest=new Map(changes.filter(c=>c.service).map(c=>[c.service,c]));
  const result=[];
  for(const service of services){
    const change=latest.get(service.id);
    if(change?.type==='remove') continue;
    if(change?.type==='edit') result.push({...service,serviceIcon:change.serviceIcon??service.serviceIcon,name:change.name,host:change.host,version:change.version});
    else if(change?.type==='move') result.push({...service,host:change.host});
    else result.push(service);
  }
  return result.concat(changes.filter(c=>c.type==='new'));
}

export function groups(services,grouped=true) {
  const map=new Map();
  for(const service of services){
    const app=grouped && service.app;
    const id=app ? 'app:'+app : service.id;
    if(!map.has(id)) map.set(id,{id,name:app ? app.split('/').at(-1).replace(/ · retirada$/,'') : service.name,items:[],app:Boolean(app)});
    map.get(id).items.push(service);
  }
  return [...map.values()].sort((a,b)=> Number(b.app)-Number(a.app));
}

// An expanded child is a member of the selection, not the selected row.
export function isSelectedRow(items,focus){
  return focus.size>0 && items.length===focus.size && items.every(item=>focus.has(item.id));
}

export function label(service){
  const name=service.name.split(' · ').at(-1) || service.name;
  return name[0].toUpperCase()+name.slice(1);
}

export function reorder(hosts,source,destination){
  const ids=hosts.map(h=>h.id);
  if(!ids.includes(source)||!ids.includes(destination)) return ids;
  const next=ids.filter(id=>id!==source);
  next.splice(ids.indexOf(destination),0,source);
  return next;
}

export function plannedKind(change){
  if(change.type!=='remove')return change.type;
  if(change.status==='Confirmado en demo')return null;
  return change.status==='Pendiente de confirmación'?'deletion':'retirement';
}

export function batches(changes){
  const map=new Map();
  for(const change of changes){
    const key=change.batch ?? change.id;
    if(!map.has(key)) map.set(key,[]);
    map.get(key).push(change);
  }
  return [...map.values()];
}

export function plan(previous,entries){
  const ids=new Set(entries.map(c=>c.service).filter(Boolean));
  if(previous.some(c=>ids.has(c.service)&&(c.type!==entries[0].type||c.type==='remove'||c.status!=='Borrador')))
    throw new Error('Revisa el cambio pendiente de este servicio antes de añadir otro.');
  return previous.filter(c=>!ids.has(c.service)).concat(entries);
}

// Keep only known edges. Extend the selected application's routes to upstream
// proxies, without inventing a direct link across a hidden intermediate.
export function graphData(snapshot,services,selection) {
  const visible=new Set(services.map(service=>service.id));
  const main=new Set(selection.map(s=>s.id).filter(id=>visible.has(id)));
  const related=new Set(main);
  const routes=[];
  const links=new Map();
  function add(from,to,kind){
    if(!visible.has(from)||!visible.has(to)) return;
    related.add(from);
    related.add(to);
    links.set(JSON.stringify([from,to,kind]),{from,to,kind});
  }
  const routeNodes=new Set(main);
  let previousSize=-1;
  while(routeNodes.size!==previousSize){
    previousSize=routeNodes.size;
    for(const route of snapshot.routes ?? []){
      const ids=[route.from,route.via,route.to].filter(Boolean);
      if(!ids.every(id=>visible.has(id))) continue;
      if(!ids.some(id=>main.has(id)) && !routeNodes.has(route.to)) continue;
      if(!routes.includes(route)) routes.push(route);
      routeNodes.add(route.from);
      for(let i=1;i<ids.length;i++) add(ids[i-1],ids[i],'route');
    }
  }
  const edges=[];
  const routed=new Set(related);
  for(const repo of snapshot.repositories){
    for(const edge of repo.edges){
      if((routed.has(edge.from)||main.has(edge.to)) && visible.has(edge.from)&&visible.has(edge.to)){
        edges.push(edge);
        add(edge.from,edge.to,'dependency');
      }
    }
  }
  // Start with entry points. Rank each reachable service once, including
  // connections inside the application and cycles from consumer manifests.
  const connections=[...links.values()];
  const incoming=new Set(connections.map(c=>c.to));
  const outgoing=new Map();
  for(const {from,to} of connections){
    if(!outgoing.has(from))outgoing.set(from,[]);
    outgoing.get(from).push(to);
  }
  const levels=new Map();
  const pending=new Map();
  for(const {to} of connections)pending.set(to,(pending.get(to)??0)+1);
  function visit(id){
    if(!levels.has(id))levels.set(id,0);
    for(const to of outgoing.get(id)??[]){
      if(!pending.get(to))continue;
      levels.set(to,Math.max(levels.get(to)??0,levels.get(id)+1));
      pending.set(to,pending.get(to)-1);
      if(!pending.get(to))queue.push(to);
    }
  }
  const queue=[...related].filter(id=>!incoming.has(id));
  for(const id of queue)visit(id);
  for(const id of related)if(!levels.has(id))levels.set(id,0);
  const appLevel=Math.max(0,...[...main].map(id=>levels.get(id)));
  for(const id of main)if(!incoming.has(id)&&!outgoing.has(id))levels.set(id,appLevel);
  // Place workers that only share outgoing dependencies next to their peers.
  for(const id of main)if(!incoming.has(id)&&outgoing.has(id)){
    const peers=outgoing.get(id).map(to=>levels.get(to)-1);
    levels.set(id,Math.max(0,Math.min(...peers)));
  }
  const columns=new Map();
  for(const service of services.filter(s=>related.has(s.id))){
    const level=levels.get(service.id);
    if(!columns.has(level)) columns.set(level,[]);
    columns.get(level).push(service);
  }
  const positions=[];
  for(const [level,column] of columns){
    column.sort((a,b)=>Number(connections.some(c=>c.from===a.id))-Number(connections.some(c=>c.from===b.id)) ||
      label(a).localeCompare(label(b)));
    column.forEach((service,i)=>positions.push({service,x:level*280,y:(i-(column.length-1)/2)*98}));
  }
  return {positions,connections,related,edges,routes};
}


// Read incoming and outgoing endpoints from the same directed connections
// as the graph. Never join two like-named services on different hosts.
export function hostRelations(snapshot,services,selection,grouped=true){
  const focus=new Set(selection.map(s=>s.id));
  const links=new Map();
  if(!focus.size)return {focus,links,targets:[],connections:[]};
  const graph=graphData(snapshot,services,selection);
  const connections=graph.connections.filter(({from,to})=>focus.has(from)!==focus.has(to));
  for(const {from,to,kind} of connections){
    const outgoing=focus.has(from);
    const id=outgoing?to:from;
    const relation=kind==='route'?'Ruta':outgoing?'Usa':'Lo usan';
    if(!links.has(id))links.set(id,new Set());
    links.get(id).add(relation);
  }
  const targets=new Map();
  for(const item of services){
    if(!links.has(item.id))continue;
    const name=grouped&&item.app?item.app.split('/').at(-1):item.name;
    for(const direction of links.get(item.id)){
      const key=JSON.stringify([direction,item.host,grouped&&item.app?item.app:item.id]);
      if(!targets.has(key))targets.set(key,{key,name,direction,host:item.host,ids:[]});
      targets.get(key).ids.push(item.id);
    }
  }
  // Prioritize direct peers in the horizontally scrollable mobile list.
  const ordered=[...targets.values()].sort((a,b)=>Number(a.direction==='Ruta')-Number(b.direction==='Ruta'));
  return {focus,links,targets:ordered,connections};
}
