// Redirect stdout to a temporary file for an isolated, synthetic browser review.
const hosts=['Alba','Delta','Norte','Oeste','Sur'].map(name=>({
  id:name.toLowerCase(),name,runtime:'k3s · demo',os:'Linux'
}));
const services=[];
const repositories=[];
const routes=[];
function service(host,name,icon){
  const id='demo-'+services.length;
  services.push({id,name,host,icon,state:'Declarado',version:'1.0'});
  return id;
}
function app(name,host,modules){
  const cards=modules.map(part=>service(host,name+' · '+part));
  const repo={name,cards,edges:[]};
  repositories.push(repo);
  return repo;
}
const catalog=app('Catálogo','norte',['Backend','Admin','Portal','Pedidos','Pagos','Email']);
app('Tienda','delta',['Portal','API','Pedidos']);
app('Informes','oeste',['Portal','API']);
app('Archivo','sur',['Workers','Portal']);
const db=service('delta','MongoDB','mongodb');
const gateway=service('norte','Traefik gateway');
const proxy=service('alba','Proxy gateway');
routes.push({from:proxy,to:gateway});
for(const to of catalog.cards.slice(0,5)) routes.push({from:gateway,to});
for(const from of [catalog.cards[0],catalog.cards[5]]) catalog.edges.push({from,to:db});
for(const host of ['alba','delta','norte','oeste']){
  service(host,'PostgreSQL','postgresql');
  service(host,'NATS');
  service(host,'Mailpit');
  service(host,'Grafana','grafana');
  service(host,'kube state metrics');
  service(host,'cert manager');
}
console.log(JSON.stringify({schemaVersion:1,generatedAt:new Date().toISOString(),hosts,services,repositories,routes}));
