import {Audit} from './Audit.jsx';
import {ClockCounterClockwise} from '@phosphor-icons/react';
import {PortalBrand} from "./Brand.jsx";
import React,{lazy,Suspense,useEffect,useMemo,useState} from 'react';
import {Browser,Database,Network,Cube,Pulse,HardDrives as Machine,ArrowRight,Camera,Eye,EyeSlash,Gear,GitBranch,Graph,HardDrives,MagnifyingGlass,Moon,Plus,SignOut,Stack,Sun} from '@phosphor-icons/react';
import {useDrafts} from './useDrafts.js';
import {PreferencesPage,useMapPreferences} from './MapPreferences.jsx';
import {orderedHosts} from './mapPresentation.js';
import {plannedKind,batches,graphData,instances,layers,plan,projected,reorder,serviceLayers} from './workspace.js';
import {Dialogs} from './Dialogs.jsx';
import {HostBoard} from './HostBoard.jsx';

const ServiceGraph=lazy(()=>import('./Graph.jsx'));
const layerIcons={application:Browser,backend:Database,gateway:Network,kubernetes:Cube,observability:Pulse,infrastructure:Machine};

function stored(key,fallback) {
  try {return JSON.parse(localStorage.getItem(key))??fallback;} catch {return fallback;}
}
function navPage(){
  return location.hash==='#auditoria'?'audit':location.hash==='#preferencias'?'preferences':location.hash==='#grafo'?'graph':'hosts';
}

export function savedTheme(){return stored('map-theme','dark')==='light'?'light':'dark';}

export function App({snapshot,logout}){
  const [theme,setTheme]=useState(savedTheme);
  const [hidden,setHidden]=useState(()=>stored('map-hidden',['observability','kubernetes']));
  const [page,setPage]=useState(navPage);
  const [lastView,setLastView]=useState('#hosts');
  const [query,setQuery]=useState('');
  const [host,setHost]=useState('');
  const [selectedId,setSelectedId]=useState('');
  const [boardSelection,setBoardSelection]=useState(null);
  const [grouped,setGrouped]=useState(true);
  const [project,setProject]=useState(false);
  const [modal,open]=useState(null);
  const [ci,setCi]=useState(false);
  const [connections,setConnections]=useState(true);
  const [filter,setFilter]=useState('Todos');
  const services=useMemo(()=>instances(snapshot),[snapshot]);
  const [changes,setChanges,draftStatus,history,{images,chooseImage}]=useDrafts([]);
  const {preferences,save,status}=useMapPreferences();

  useEffect(()=>{
    function navigate(){setPage(navPage());open(null);}
    window.addEventListener('hashchange',navigate);
    return ()=>window.removeEventListener('hashchange',navigate);
  },[]);
  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    try {
      localStorage.setItem('map-theme',JSON.stringify(theme));
      localStorage.setItem('map-hidden',JSON.stringify(hidden));
    } catch {}
  },[theme,hidden]);

  if(page==='audit') return <Audit back={lastView} theme={theme} setTheme={setTheme}/>;
  if(!preferences) return <p role="status">{status||'Cargando preferencias…'}</p>;
  if(page==='preferences') return <PreferencesPage theme={theme} setTheme={setTheme} preferences={preferences} save={save} status={status}
    onBack={()=>{location.hash=lastView}}/>;
  const graphPage=page==='graph';
  const hosts=orderedHosts([...snapshot.hosts,...changes.filter(c=>c.type==='host')
    .map(c=>({id:c.host,name:c.name,runtime:'Proyectado'}))],preferences.hostOrder)
    .map(h=>({...h,image:images[h.id],roles:preferences.roles[h.id]??[]}));
  const hostName=id=>hosts.find(h=>h.id===id)?.name??id;
  const available=hosts.filter(h=>ci||!h.ciOnly);
  const filterHost=available.some(h=>h.id===host)?host:'';
  const shownHosts=available.filter(h=>!filterHost||filterHost===h.id);
  const visible=s=>!serviceLayers(s).some(layer=>hidden.includes(layer));
  const matches=s=>(s.name+' '+(s.app??'')+' '+hostName(s.host)).toLowerCase().includes(query.trim().toLowerCase());
  const shown=(graphPage&&project?projected(services,changes):services)
    .filter(s=>visible(s)&&available.some(h=>h.id===s.host));
  const inventory=shown.filter(s=>matches(s)&&(!filterHost||s.host===filterHost));
  const selected=selectedId?shown.find(s=>s.id===selectedId):inventory.find(s=>s.app)??inventory[0];
  const focus=!selected?[]:selected.app?shown.filter(s=>s.app===selected.app):[selected];
  const graph=graphData(snapshot,shown,focus);
  const active=services.find(s=>s.id===selected?.id);
  const proposals=batches(changes);
  const summary=Object.entries({move:'traslado',retirement:'retirada',deletion:'delete',host:'host',new:'alta',edit:'edición'})
    .map(([type,title])=>{
      const count=proposals.filter(b=>plannedKind(b[0])===type).length;
      return count?(count+' '+(count===1?title:type==='edit'?'ediciones':title+'s')):'';
    }).filter(Boolean).join(' · ');
  function inspect(group){
    if(!group){setBoardSelection(null);return;}
    setSelectedId(group.items[0].id);
    setBoardSelection({ids:group.items.map(s=>s.id),name:group.name,host:group.items[0].host});
  }
  function select(service){
    if(!service)return;
    if(!matches(service))setQuery('');
    setSelectedId(service.id);
    if(!graphPage){setProject(false);location.hash='#grafo';}
  }
  function reorderHost(source,destination){
    if(source===destination)return;
    save({...preferences,hostOrder:reorder(hosts,source,destination)});
  }
  function undo(batch){
    if(!batch)return;
    const ids=batch.map(c=>c.id);
    setChanges(old=>{
      if(batch.some(c=>c.type==='host'&&old.some(other=>other.host===c.host&&other.id!==c.id)))
        throw new Error('Deshaz primero los cambios que usan este host.');
      return old.filter(c=>!ids.includes(c.id));
    });
  }
  function submit(items){
    const batch=items.length>1?crypto.randomUUID():undefined;
    const entries=items.map(item=>({...item,batch,id:crypto.randomUUID(),status:item.type==='remove'?'Retirada proyectada':'Borrador'}));
    setChanges(old=>plan(old,entries));
  }
  function move(group,to){
    if(group.items[0].host===to)return;
    submit(group.items.map(s=>({type:'move',service:s.id,host:to})));
    setBoardSelection(null);
    setSelectedId(group.items[0].id);
  }
  function retire(group,reason,impactReviewed){
    submit(group.items.map(s=>({type:'remove',service:s.id,host:s.host,reason,impactReviewed})));
  }
  const hostSelect=<select aria-label="Filtrar por host" value={filterHost} onChange={e=>setHost(e.target.value)}>
    <option value="">Todos los hosts</option>
    {available.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
  </select>;
  const feedback=!/^Borrador (listo|guardado)/.test(draftStatus)?draftStatus:
      status.startsWith('No')||status.startsWith('Guardando')?status:'';
  return <div className="app">
    <header className="top">
      <PortalBrand/>
      <nav>
        <a href="#hosts" aria-current={!graphPage?'page':undefined}><HardDrives/> Hosts</a>
        <a href="#grafo" aria-current={graphPage?'page':undefined}><Graph/> Grafo</a>
        <a href="#auditoria" onClick={()=>setLastView(graphPage?'#grafo':'#hosts')}><ClockCounterClockwise/> Auditoría</a>
      </nav>
      {graphPage&&<label className="search"><MagnifyingGlass/><input type="search" value={query} placeholder="Buscar app o servicio"
        aria-label="Buscar app o servicio" onChange={e=>{setQuery(e.target.value);setBoardSelection(null)}}/></label>}
      <div className="top-actions">
        <button className="icon" title="Capturar mapa" disabled={graphPage?!selected:!inventory.length} onClick={()=>open({type:'capture'})}><Camera/></button>
        <button className="icon" title="Preferencias" onClick={()=>{setLastView(graphPage?'#grafo':'#hosts');location.hash='#preferencias'}}><Gear/></button>
        <button className="icon" title={theme==='dark'?'Tema claro':'Tema oscuro'} onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun/>:<Moon/>}</button>
        <button className="icon" title="Cerrar sesión" onClick={logout}><SignOut/></button>
        <button className="primary" onClick={()=>open({type:'create'})}><Plus/> Nuevo</button>
      </div>
    </header>
    <div className="layers">
      <strong><Stack/>Capas</strong>
      {Object.entries(layers).map(([id,name])=>{
        const off=hidden.includes(id);
        const Icon=layerIcons[id];
        return <button key={id} aria-pressed={!off} onClick={()=>setHidden(off?hidden.filter(x=>x!==id):[...hidden,id])}>
          {off?<EyeSlash/>:<Eye/>}<Icon className={id}/>{name}
        </button>;
      })}
      <button className="reset" onClick={()=>setHidden([])}>Mostrar todo</button>
    </div>
    {graphPage?<Suspense fallback={<p role="status">Cargando grafo…</p>}><ServiceGraph colors={preferences.colors} graph={graph} selected={selected} focus={focus} select={select} inventory={inventory} active={active}
      hostName={hostName} hostSelect={hostSelect} projected={project} setProjected={setProject}
      open={open} back={()=>{location.hash='#hosts'}} connections={connections}/></Suspense>:
      <main className="board">
        <header><h1>Mapa de servicios</h1><span>{shownHosts.length} hosts</span>
          <div className="board-filters">
            <label className="search"><MagnifyingGlass/><input type="search" value={query} placeholder="Buscar app o servicio"
        aria-label="Buscar app o servicio" onChange={e=>{setQuery(e.target.value);setBoardSelection(null)}}/></label>
            {hostSelect}
            <div className="status-tabs" role="group" aria-label="Estado">
              {['Todos','Desplegados','Proyectados'].map(value=><button key={value}
                aria-pressed={filter===value} onClick={()=>setFilter(value)}>{value}</button>)}
            </div>
            <label><input type="checkbox" checked={connections} onChange={e=>setConnections(e.target.checked)}/>Ver conexiones</label>
            <label><input type="checkbox" checked={grouped} onChange={e=>{setGrouped(e.target.checked);setBoardSelection(null)}}/>Agrupar por aplicación</label>
          </div>
        </header>
        <HostBoard hosts={shownHosts} services={shown} matches={matches} grouped={grouped}
          snapshot={snapshot} selection={boardSelection} inspect={inspect} changes={changes}
          hostName={hostName} select={select} open={open} reorder={reorderHost} move={move} undo={undo}
          colors={preferences.colors} visibility={s=>visible(s)&&matches(s)} filter={filter} connections={connections}/>
      </main>}
    <footer className="draft-bar">
      <button onClick={()=>open({type:'review'})}><GitBranch/> Borrador</button>
      <span>{summary||(changes.length?'Confirmado en demo':'Sin cambios')}</span>
      {feedback&&<strong role="status">{feedback}</strong>}
    <details className="view-options">
      <summary>Vista</summary>
      <section>
        <label><input type="checkbox" checked={ci} onChange={e=>setCi(e.target.checked)}/>Hosts solo de CI</label>
        {graphPage&&<label><input type="checkbox" checked={connections} onChange={e=>setConnections(e.target.checked)}/>Ver conexiones</label>}
        <a href="/snapshot.json" target="_blank" rel="noreferrer">Inventario JSON</a>
        <small>{new Date(snapshot.generatedAt).toLocaleString('es-ES')}</small>
        <small>{__PORTAL_VERSION__?'v'+__PORTAL_VERSION__:'Vista previa'}</small>
      </section>
    </details>
      <button className="primary" onClick={()=>open({type:'review'})}>Revisar cambios <ArrowRight/></button>
    </footer>
    {modal&&<Dialogs key={modal.type} modal={modal} open={open} chooseImage={chooseImage} hosts={hosts} hostName={hostName}
      snapshot={snapshot} services={services} select={select} move={move} reorder={reorderHost} add={item=>submit([item])}
      retire={retire} preferences={preferences} save={save} status={status} theme={theme}
      shown={graphPage?shown:inventory} graph={connections?(graphPage?graph:graphData(snapshot,inventory,inventory)):{...graph,related:graphPage?graph.related:new Set(),routes:[],edges:[]}}
      review={{changes,setChanges,draftStatus,history,undo}}/>}
  </div>;
}
