import {infrastructure} from './ownership.mjs';
import {serviceIcons} from './serviceIcons.mjs';
import {loadCatalogue} from './releaseCatalogue.mjs';
import {hardwareStore} from './hardware.mjs';
import {classification} from './classification.mjs';
import {portalSession} from './session.mjs';
import {assertInfrastructureBootstrap,manifestStore,publishManifest} from './manifests.mjs';
import {deploymentOperations} from './deployments.mjs';
import {createChangeStore} from './changeStore.mjs';
import {createMcpHandler} from './mcp.mjs';
import {createSlack,slackDefaults} from './slack.mjs';
import { createServer } from 'node:http';
import {openStorage} from './storage.mjs';
import {assignHostImages,hostImages,defaultPreferences,preferenceError} from './mapPreferences.mjs';
import {join,dirname} from 'node:path';
import { readFile, readdir } from 'node:fs/promises';

const authorize = await portalSession({account:process.env.PORTAL_SUPERADMIN_USERNAME,file:process.env.PORTAL_PASSWORD_HASH_FILE,origin:process.env.PORTAL_ORIGIN});
const staticRoot = process.env.PORTAL_STATIC_ROOT;
const assets = new Set(staticRoot ? await readdir(staticRoot,{recursive:true,withFileTypes:true})
  .then(entries=>entries.filter(entry=>entry.isFile()).map(entry=>(entry.parentPath+'/'+entry.name).slice(staticRoot.length))) : []);
const mime = {html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',
  woff2:'font/woff2',json:'application/json',svg:'image/svg+xml',png:'image/png',ico:'image/x-icon'};
const inventory = process.env.PORTAL_INVENTORY_FILE
  ? JSON.parse(await readFile(process.env.PORTAL_INVENTORY_FILE,'utf8'))
  : {schemaVersion:1,generatedAt:new Date().toISOString(),hosts:[],services:[],repositories:[],routes:[]};
if (inventory.schemaVersion !== 1 || !Number.isFinite(Date.parse(inventory.generatedAt)) ||
    !['hosts','services','repositories','routes'].every(key=>Array.isArray(inventory[key])) ||
    new Set(inventory.hosts.map(h=>h.id)).size !== inventory.hosts.length) throw Error('Invalid inventory');
if (process.argv.includes('--infrastructure-only')) assertInfrastructureBootstrap(inventory);
const file = process.env.PORTAL_DRAFT_FILE ?? '/data/drafts.json';
const types = new Set(['host', 'new', 'edit', 'move', 'remove']);
const statuses = new Set(['Borrador', 'Retirada proyectada', 'Pendiente de confirmación', 'Confirmado en demo']);
process.umask(0o077);
const legacyDrafts = process.env.PORTAL_BOOTSTRAP_EMPTY === 'true' ? undefined : file;
const database = process.env.PORTAL_DATABASE ?? join(dirname(file),'portal.sqlite');
const storage = openStorage(database,legacyDrafts);
const categories=classification(storage,inventory);
const hardware=hardwareStore(storage,inventory);
const saveManifest = await manifestStore(storage,inventory,join(dirname(database),'manifests'),next=>{
  categories.apply(next);
  hardware.restore(next);
});
const runtime=process.env.PORTAL_RUNTIME_VERSION ??
  JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
const releaseNotes=loadCatalogue(runtime,process.env.PORTAL_RELEASE_BATCH);
const slack=createSlack(storage,{...slackDefaults(process.env.PORTAL_SLACK_DIRECTORY),releaseNotes});
function syncInventory(){
  try { slack.inventoryChanged(inventory,runtime); }
  catch { console.warn('Infra Map: could not compare the inventory for Slack'); }
}
storage.onAudit(event=>{
  if(['Publicación de manifiesto','Actualizó hardware','Actualizó categoría'].includes(event.action)&&(!event.result||event.result==='Correcto'))syncInventory();
  else slack.event(event);
});
function syncHostImages(changes) {
  const previous=storage.get('hostImages')??{};
  const next=assignHostImages(inventory.hosts,changes,previous);
  if(JSON.stringify(previous)!==JSON.stringify(next)) storage.set('hostImages',next);
}
const changesStore = createChangeStore(storage,inventory,valid,syncHostImages);
storage.transaction(()=>syncHostImages(changesStore.read().changes));
function boardState(state) {
  return {...state,hostImages:storage.get('hostImages')};
}
const deployments = deploymentOperations(storage.deployments,inventory);
const mcp = createMcpHandler(changesStore,{...deployments,confirm(repository,input,context){
  return storage.transaction(()=>{
    const result=deployments.confirm(repository,input);
    const service=inventory.services.find(s=>s.id===input.serviceInstanceId);
    storage.audit({...context,actor:repository,kind:'Sistema',channel:'MCP',action:'Confirmación de despliegue',
      resource:input.serviceInstanceId,serviceName:service?.name,host:service?.host,to:input.version,run:input.runId,result:result.error?'Rechazado':result.status==='duplicate'?'Duplicado':'Correcto'});
    return result;
  });
}},inventory,storage.audit);
const portal={actor:process.env.PORTAL_SUPERADMIN_USERNAME,kind:'Usuario',channel:'Portal'};
storage.audit({kind:'Sistema',actor:'Infra Map',channel:'Servidor',action:'Inicio',resource:'Auditoría'});

function respond(response, status, body) {
  response.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
  response.end(JSON.stringify(body));
}

function valid(changes) {
  if (!Array.isArray(changes) || changes.length > 2000) return false;
  const ids = new Set();
  return changes.every(change => {
    if (!change || typeof change !== 'object' || Array.isArray(change) ||
        !types.has(change.type) || !statuses.has(change.status)) return false;
    const required = ['id', 'host', ...(['move','edit','remove'].includes(change.type) ? ['service'] : []),
      ...(['host','new','edit'].includes(change.type) ? ['name'] : [])];
    if (required.some(key => typeof change[key] !== 'string' || !change[key].trim()) || ids.has(change.id)) return false;
    if ('serviceIcon' in change && change.serviceIcon!=='auto' && !Object.hasOwn(serviceIcons,change.serviceIcon)) return false;
    ids.add(change.id);
    return Object.entries(change).every(([key,value]) =>
      ['id','type','service','host','name','version','icon','serviceIcon','status','reason','impactReviewed','batch'].includes(key) && typeof value === 'string' && value.length <= 512);
  });
}

createServer(async (request,response) => {
  if(request.url==='/api/v1/hardware'){
    try {
      const status=await hardware.publish(request);
      return respond(response,status,status===200?hardware.receipt():{});
    }
    catch { return respond(response,500,{}); }
  }
  if(request.url==='/api/v1/categories') {
    if(!mcp.isPublisher(request)) return respond(response,401,{});
    const status=()=>({revision:inventory.categoryRevision,
      services:inventory.services.filter(s=>s.id.startsWith(infrastructure+':')).map(({id,category})=>({id,category})),
      audit:storage.receipts().map(({id,revision,instance,to,commit,action})=>({id,revision,instance,to,commit,action}))});
    if(request.method==='GET') return respond(response,200,status());
    if(request.method!=='PUT') return respond(response,405,{});
    if(request.headers['content-type']!=='application/json') return respond(response,415,{});
    try {
      let body='';
      for await(const chunk of request) {
        body+=chunk;
        if(body.length>16384) return respond(response,413,{});
      }
      const run=request.headers['x-infra-map-run'];
      const code=categories.update(JSON.parse(body),/^\d{1,20}$/.test(run??'')?run:undefined);
      return respond(response,code,code===200?status():{});
    } catch(error){return respond(response,error instanceof SyntaxError?400:500,{});}
  }
  if (request.url === '/api/v1/manifest') {
    const owner=mcp.repository(request);
    return publishManifest(request,status=>{
      if(owner) storage.audit({repository:owner,repositorySource:mcp.isPublisher(request)?'declared':'credential',
        kind:'Sistema',actor:mcp.isPublisher(request)?'Publicador CI':owner,channel:'API',action:'Publicación de manifiesto',
        resource:owner,result:status===200?'Correcto':'Rechazado',status});
      respond(response,status,{status});
    },owner,saveManifest);
  }
  if (request.url === '/mcp') {
    try { await mcp(request,response); }
    catch (error) {
      console.error('MCP request failed',error.code);
      if (!response.headersSent) respond(response,500,{error:'MCP request failed'});
    }
    return;
  }
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('Referrer-Policy','no-referrer');
  response.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const path = request.url.split('?')[0];
  if (path === '/healthz' && request.method === 'GET') return respond(response,200,{ok:true});
  if(path==='/api/session' && ['POST','DELETE'].includes(request.method)){
    response.once('finish',()=>{
      const success=response.statusCode===200;
      if(request.method==='DELETE' ? !response.validLogout : !success && response.statusCode!==401) return;
      storage.audit({...portal,...(!success?{actor:'Sin identificar',kind:'Desconocido'}:{}),
        action:request.method==='POST'?'Inicio de sesión':'Cierre de sesión',resource:'Infra Map',
        result:success?'Correcto':'Denegado',status:response.statusCode});
    });
  }
  if (path === '/snapshot.json' || path.startsWith('/api/')) {
    try {
      if (await authorize(request,response,respond) !== true) return;
    } catch { return respond(response,500,{error:'No se pudo validar la sesión'}); }
  }
  if(path==='/api/release-notes' && request.method==='GET'){
    return respond(response,200,{version:runtime,changes:releaseNotes});
  }
  if(path==='/api/audit' && request.method==='GET'){
    const cursor=new URL(request.url,'http://localhost').searchParams.get('before');
    if(cursor!==null && (!Number.isSafeInteger(Number(cursor))||Number(cursor)<1))return respond(response,400,{});
    return respond(response,200,storage.events(cursor===null?undefined:Number(cursor)));
  }
  if (path === '/snapshot.json') {
    if (request.method !== 'GET') return respond(response,405,{});
    return respond(response,200,inventory);
  }
  if (request.url === '/api/deployments' && request.method === 'GET') {
    return respond(response,200,deployments.list());
  }
  const notifications=path==='/api/slack'||path==='/api/slack/test';
  if(notifications && request.method==='GET')return respond(response,200,slack.view());
  const imageEdit = path==='/api/host-images';
  const preferences = request.url === '/api/preferences';
  if (request.url !== '/api/drafts' && !imageEdit && !preferences && !notifications) {
    const pathname = request.url.split('?',1)[0];
    const asset = pathname === '/' ? '/index.html' : pathname;
    if (!(asset === '/index.html' || asset.startsWith('/assets/') || asset.startsWith('/icons/')) || !assets.has(asset) || !['GET','HEAD'].includes(request.method)) return respond(response,404,{error:'Ruta desconocida'});
    try {
      const content = await readFile(staticRoot + asset);
      response.writeHead(200,{'Content-Type':mime[asset.split('.').at(-1)] ?? 'application/octet-stream',
        'Content-Length':content.length,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
      return response.end(request.method === 'HEAD' ? undefined : content);
    } catch {
      return respond(response,404,{error:'Archivo no disponible'});
    }
  }
  if (!imageEdit && request.method === 'GET') return respond(response,200,preferences ? storage.get('preferences') ?? defaultPreferences : boardState(changesStore.read()));
  if (request.method !== 'PUT' || request.headers['content-type'] !== 'application/json') {
    return respond(response,415,{error:'Se requiere JSON'});
  }
  let body = '';
  try {
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 262144) return respond(response,413,{error:'Borrador demasiado grande'});
    }
    const payload = JSON.parse(body);
    if(notifications){
      const result=await slack.update(payload,path.endsWith('/test'),portal,request.headers.cookie);
      if(result?.error)return respond(response,409,result);
      return respond(response,result?200:400,result??{error:'Invalid Slack settings'});
    }
    if(imageEdit) {
      const {host,image}=payload??{};
      if(typeof host!=='string'||!hostImages.includes(image)) return respond(response,400,{});
      const images=storage.transaction(()=>{
        const current=storage.get('hostImages');
        if(!Object.hasOwn(current,host)) return null;
        const next={...current,[host]:image};
        storage.set('hostImages',next);
        storage.audit({...portal,action:'Cambió imagen de host',resource:host,from:current[host],to:image});
        return next;
      });
      return respond(response,images?200:404,images??{});
    }
    if (preferences) {
      const error = preferenceError(payload);
      if (error) return respond(response,400,{error});
      storage.transaction(()=>{
        storage.set('preferences',payload);
        storage.audit({...portal,action:'Guardó preferencias',resource:'Mapa'});
      });
      return respond(response,200,payload);
    }
    const {revision,changes} = payload;
    if (!Number.isSafeInteger(revision) || !valid(changes)) return respond(response,400,{error:'Borrador inválido'});
    const result = changesStore.replace(revision,changes,'portal');
    respond(response,result.status,result.status===200?boardState(result.value):result.value);
  } catch (error) {
    if (error instanceof SyntaxError) return respond(response,400,{error:'JSON inválido'});
    console.error('Draft storage failed',error.code);
    return respond(response,500,{error:'No se pudo guardar el borrador'});
  }
}).listen(Number(process.env.PORTAL_DRAFT_PORT ?? 8080),process.env.PORTAL_DRAFT_HOST ?? '0.0.0.0',syncInventory);
