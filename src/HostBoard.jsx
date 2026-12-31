import {hostPaths} from './hostPaths.js';
import {HostCounters,ChangeMarkers} from './HostChanges.jsx';
import {hostImagePath} from '../server/mapPreferences.mjs';
import {embeddedStorage} from './mapPresentation.js';
import React,{useState,useRef,useEffect} from 'react';
import {ArrowArcLeft,CaretRight,CaretDown,DotsSixVertical,Info,Graph,Trash,X,ArrowRight,ArrowLeft,ArrowsLeftRight} from '@phosphor-icons/react';
import {plannedKind,groups,label,batches,hostRelations,isSelectedRow} from './workspace.js';
import {ServiceIcon} from './ServiceIcon.jsx';
import {category} from './mapPresentation.js';

function BoardPaths({board,relations}) {
  const [{moves,links},setLines]=useState({moves:[],links:[]});
  useEffect(()=>{
    const root=board.current;
    function trace(){
      const bounds=root.getBoundingClientRect();
      const rows=[...root.querySelectorAll('[data-move]')];
      const paths=[];
      for(const to of root.querySelectorAll('[data-drop]')){
        const from=rows.find(row=>row.dataset.move===to.dataset.drop);
        if(!from) continue;
        const a=from.getBoundingClientRect(),b=to.getBoundingClientRect();
        const lane=from.closest('.instances').getBoundingClientRect();
        if(a.top<lane.top-1 || a.bottom>lane.bottom+1) continue;
        const right=a.left<b.left;
        const track=to.parentElement.getBoundingClientRect();
        // The arrow lands on the top edge, even if a long card scrolls below it.
        if(b.top>=track.bottom-1 || b.top<track.top-1) continue;
        const x=(right?a.right:a.left)-bounds.left;
        const y=a.top+a.height/2-bounds.top;
        const gutter=x+(right?17:-17);
        const tx=(right?b.left+29:b.right-29)-bounds.left;
        const ty=b.top-bounds.top-3;
        // Vertical segment stays in the source gutter until the projections strip.
        paths.push('M '+x+' '+y+' Q '+gutter+' '+y+' '+gutter+' '+(y+18)+
          ' V '+(ty-28)+' Q '+gutter+' '+(ty-14)+' '+(gutter+(right?14:-14))+' '+(ty-14)+
          ' H '+(tx+(right?-12:12))+' Q '+tx+' '+(ty-14)+' '+tx+' '+ty);
      }
      setLines({moves:paths,links:hostPaths(root,bounds,relations)});
    }
    const observer=new ResizeObserver(trace);
    observer.observe(root);
    for(const child of root.querySelectorAll('.instances, .rack-row, .proposals')) observer.observe(child);
    root.addEventListener('scroll',trace,true);
    trace();
    return ()=>{observer.disconnect();root.removeEventListener('scroll',trace,true)};
  },[board,relations]);
  return <svg className="lines" width="100%" height="100%" aria-hidden>
    <defs><marker id="move" viewBox="0 0 9 10" refX="6" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M 0 0 L 9 5 L 0 10 Z" fill="var(--accent)"/></marker></defs>
    <defs><marker id="host-link" viewBox="0 0 7 9" refX="7" refY="4.5" markerWidth="7" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L7 4.5 L0 9Z" fill="var(--route)"/></marker></defs>
    {links.map(d=><path key={d} d={d} stroke="var(--route)" strokeWidth="2" strokeDasharray="5 4" fill="none" markerEnd="url(#host-link)"/>)}
    {moves.map((d,i)=><path key={i} d={d} stroke="var(--accent)" strokeWidth="2" fill="none" markerEnd="url(#move)"/>)}
  </svg>;
}

export function HostBoard({hosts,snapshot,services:visible,grouped,selection,inspect,matches,changes,hostName,select,open,reorder,move,undo,colors,visibility,filter,connections}){
  const [filters,setFilters]=useState({});
  const planned=new Map(changes.filter(c=>c.type==='remove'&&plannedKind(c)).map(c=>[
    c.service,{...c,kind:plannedKind(c)}
  ]));
  const [expanded,setExpanded]=useState({});
  const [target,setTarget]=useState('');
  const [source,setSource]=useState(null);
  const drag=useRef();
  const board=useRef();
  const deployed=s=>filter!=='Proyectados' && (filter==='Todos'||s.state!=='Declarado');
  const onBoard=visible.filter(s=>hosts.some(h=>h.id===s.host));
  const focus=selection?onBoard.filter(s=>selection.ids.includes(s.id)&&deployed(s)):[];
  const {focus:focused,links,targets,connections:relations}=hostRelations(snapshot,onBoard.filter(deployed),focus,grouped);
  const relatedApps=new Set(onBoard.filter(s=>s.app&&links.has(s.id)).map(s=>s.host+'\0'+s.app));
  const services=visible.filter(s=>matches(s)||focused.has(s.id)||links.has(s.id)||grouped&&relatedApps.has(s.host+'\0'+s.app));
  const moves=new Map(changes.filter(c=>c.type==='move').map(c=>[c.service,c.batch??c.id]));
  const hint=useRef();
  const suppressClick=useRef(false);
  useEffect(()=>{
    if(!selection)return;
    const escape=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))inspect(null)};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[selection,inspect]);
  function reveal(target){
    const rack=[...board.current.querySelectorAll('[data-rack]')].find(el=>el.dataset.rack===target.host);
    const button=[...rack.querySelectorAll('.service-link')].find(el=>target.ids.some(id=>JSON.parse(el.dataset.ids).includes(id)));
    if(!button)return;
    button.focus({preventScroll:true});
    button.scrollIntoView({block:'nearest',inline:'center',behavior:'smooth'});
  }
  function start(event,item){
    if(event.button!==0||!event.isPrimary)return;
    suppressClick.current=false;
    drag.current={item,x:event.clientX,y:event.clientY};
  }
  function destination(event) {
    const element=document.elementFromPoint(event.clientX,event.clientY);
    const id=element?.closest('[data-rack]')?.dataset.rack;
    if(id===drag.current?.item.items?.[0].host && !element?.closest('[data-retire]'))return;
    return id;
  }
  function track(event){
    if(!drag.current||!event.buttons)return;
    const {x,y,item}=drag.current;
    if(!suppressClick.current && Math.hypot(event.clientX-x,event.clientY-y)<6)return;
    if(item.items)setSource(item.items[0].host);
    suppressClick.current=true;
    board.current.setPointerCapture(event.pointerId);
    hint.current.textContent=item.name;
    hint.current.style.transform='translate('+(event.clientX+10)+'px,'+(event.clientY+12)+'px)';
    hint.current.hidden=false;
    const scroll=board.current.parentElement;
    if(event.clientX<36)scroll.scrollLeft-=20;
    if(event.clientX>scroll.clientWidth-36)scroll.scrollLeft+=20;
    setTarget(destination(event));
  }
  function resetDrag(){
    drag.current=null;
    setSource(null);
    setTarget('');
    hint.current.hidden=true;
  }
  function finish(event){
    const item=drag.current?.item;
    const id=item&&suppressClick.current&&event.type==='pointerup'&&destination(event);
    resetDrag();
    if(!id)return;
    if(!item.items)reorder(item.id,id);
    else if(id===item.items[0].host)open({type:'retire',group:item});
    else move(item,id);
  }
  useEffect(()=>{
    const cancel=e=>{if(e.key==='Escape')resetDrag()};
    window.addEventListener('keydown',cancel);
    window.addEventListener('pointerup',resetDrag);
    return ()=>{
      window.removeEventListener('keydown',cancel);
      window.removeEventListener('pointerup',resetDrag);
    };
  },[]);
  function row(group,child=false){
    const {items,name}=group;
    const service=items[0],multiple=items.length>1;
    const key=service.host+group.id;
    const title=child?label(service):name;
    const retirements=items.map(s=>planned.get(s.id)).filter(Boolean);
    const count=retirements.length;
    const hasDelete=retirements.some(c=>c.kind==='deletion');
    const cancelLabel=(hasDelete?(multiple?'Cancelar cambios previstos':'Cancelar delete previsto'):'Cancelar retirada')+(multiple?' ('+count+')':'');
    const selected=isSelectedRow(items,focused);
    const directions=[...new Set(items.flatMap(s=>[...(links.get(s.id)??[])]))];
    const linked=!!directions.length;
    const accessible=title+' en '+hostName(service.host);
    const change=moves.get(items.find(s=>moves.has(s.id))?.id);
    const detail=
      multiple ? (linked?items.filter(s=>links.has(s.id)).length+' de ':'')+items.length+' servicios' : service.version && service.version!=='Sin verificar' ? service.version : service.state;
    return <React.Fragment key={key}>
      <div className={'rack-row'+(selected?' highlight inspecting':linked?' related':change?' highlight':'')+(child?' nested':'')+(count?' retiring '+(hasDelete?'deletion':'retirement'):'')}
        style={{'--category':colors[category(service)]}} onPointerDown={e=>start(e,group)}
        data-move={expanded[key]&&multiple?undefined:change}>
        {multiple && <button className="icon disclosure" aria-label={'Desplegar '+title} aria-expanded={!!expanded[key]}
          onClick={()=>setExpanded(old=>({...old,[key]:!old[key]}))}>{expanded[key]?<CaretDown/>:<CaretRight/>}</button>}
        <button className="service-link" title={'Mostrar relaciones de '+accessible} aria-pressed={selected}
          data-ids={JSON.stringify(items.map(s=>s.id))}
          onClick={()=>inspect(selected?null:{...group,name:title})}>
          <ServiceIcon service={multiple?{applicationGroup:true,app:group.id,name:title}:service}/>
          <span><strong>{title}</strong><small className={!multiple&&service.state==='Desplegado'?'live':undefined}>{linked&&<b>{directions.join(' · ')} · </b>}{multiple?detail:service.state}</small>{!multiple && embeddedStorage(service) && <small>{embeddedStorage(service)}</small>}</span>
        </button>
        {!multiple&&detail!==service.state&&<code className="card-version">{detail}</code>}
        <ChangeMarkers entries={retirements}/>
        <button className="icon view-graph" aria-label={'Ver grafo de '+accessible}
          title={'Ver grafo de '+title} onClick={()=>select(service)}><Graph/></button>
        <button className="icon grip" aria-label={'Opciones de '+title+' en '+hostName(service.host)}
          title="Mover, editar o retirar" onClick={()=>open({type:'actions',group})}><DotsSixVertical/></button>
        {count>0 && <button className="icon cancel-retirement" title={cancelLabel} aria-label={cancelLabel+' de '+accessible}
          onPointerDown={event=>event.stopPropagation()} onClick={()=>undo(retirements)}>
          <ArrowArcLeft/>
        </button>}
      </div>
      {multiple&&expanded[key]&&groups(items,false).map(item=>row(item,true))}
    </React.Fragment>;
  }

  function proposals(host){
    return batches(changes.filter(c=>c.host===host.id && !['remove','host'].includes(c.type))).map(batch=>{
      const c=batch[0];
      const items=services.filter(s=>batch.some(entry=>entry.service===s.id));
      if(c.service&&!items.length || c.type==='new'&&!visibility(c))return null;
      const title=c.name || (items.length>1?groups(items)[0].name:items[0].name);
      return <div key={c.id} data-drop={c.batch??c.id} className="proposal">
        <ServiceIcon service={c.type==="edit"?{...items[0],...c}:items[0]??c}/>
        <span><strong>{title}</strong><small>{c.type==='move'?'Desde '+hostName(items[0].host):c.type==='new'?'Nuevo servicio':'Edición'}
          {batch.length>1?' · '+batch.length+' servicios':''}</small></span>
        <button className="icon" title={'Deshacer '+title} onClick={()=>undo(batch)}><ArrowArcLeft/></button>
      </div>;
    }).filter(Boolean);
  }

  function step(direction){
    board.current.parentElement.scrollBy({left:direction*board.current.clientWidth/hosts.length,behavior:'smooth'});
  }
  return <>
    {!!focused.size&&<section className="relationship-strip" aria-label="Relaciones de la selección">
      <button className="icon" aria-label="Quitar selección" title="Quitar selección (Esc)" onClick={()=>inspect(null)}><X/></button>
      <strong>{selection.name}</strong>
      <button className="view-selected" onClick={()=>select(focus[0])}><Graph/>Ver grafo</button>
      <div className="relationship-list" aria-live="polite">
        {!targets.length&&<small>Sin relaciones visibles con estos filtros</small>}
        {targets.map(target=>{
          const Icon=target.direction==='Usa'?ArrowRight:target.direction==='Lo usan'?ArrowLeft:ArrowsLeftRight;
          return <button key={target.key} onClick={()=>reveal(target)} title={'Localizar '+target.name+' en '+hostName(target.host)}>
            <Icon/><small>{target.direction}</small>{target.name}<small>· {hostName(target.host)}</small>
          </button>;
        })}
      </div>
    </section>}
    <div className="host-scroll">
    <div ref={board} className="rack-grid" onPointerDownCapture={()=>{suppressClick.current=false}} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish}
      onClickCapture={e=>{if(suppressClick.current&&e.detail)e.stopPropagation()}} style={{'--count':hosts.length}}>
      {hosts.map((host,i)=>{
        const candidates=services.filter(s=>s.host===host.id &&
          (filter==='Proyectados'?planned.has(s.id):deployed(s)));
        const counts={retirement:0,deletion:0};
        for(const s of candidates)if(planned.has(s.id))counts[planned.get(s.id).kind]++;
        const active=counts[filters[host.id]]?filters[host.id]:null;
        const local=groups(active?candidates.filter(s=>planned.get(s.id)?.kind===active):candidates,
          grouped&&!active&&filter!=='Proyectados');
        const plans=!source&&!active&&filter!=='Desplegados'?proposals(host).filter(Boolean):[];
        const retiring=source===host.id;
        return <section key={host.id} className={'rack'+(target===host.id&&!retiring?' over':'')}
          data-rack={host.id}>
          <div className="rack-title" onPointerDown={e=>start(e,host)}>
            <button className="host-handle" aria-label={'Reordenar '+host.name+' con flechas izquierda y derecha'}
              title="Arrastra el host o usa las flechas izquierda y derecha"
              onKeyDown={e=>{
                if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
                e.preventDefault();
                const next=hosts[i+(e.key==='ArrowLeft'?-1:1)];
                if(next) reorder(host.id,next.id);
              }} onClick={()=>open({type:'details',host})}>
              <img src={hostImagePath(host.image)} alt="" draggable="false"/>
              <span><strong>{host.name}</strong><code>{host.os || "SO sin verificar"}</code></span>
            </button>
            <HostCounters host={host.name} counts={counts} active={active}
              toggle={value=>setFilters(old=>({...old,[host.id]:value}))}/>
            <button className="icon" title="Información y opciones" aria-label={'Información y opciones de '+host.name} onClick={()=>open({type:'details',host})}><Info weight="bold"/></button>
          </div>
          <div className="instances">{local.length?local.map(item=>row(item)):<p>Sin servicios visibles</p>}</div>
          {source ? retiring ?
            <span data-retire="" className={'drop retire'+(target===host.id?' active':'')}><Trash size={22}/>Retirar del host</span>
            : <span className="drop">Proyectar aquí</span>
            : plans.length>0 && <div className="plan"><div className="proposals">{plans}</div></div>}
        </section>;
      })}
      <span className="drag-label" hidden ref={hint}/>
      {connections&&!source&&<BoardPaths board={board} relations={relations}/>}
    </div>
  </div>
    <div className="paging">
      <button className="icon" title="Hosts anteriores" onClick={()=>step(-1)}><CaretRight style={{transform:'rotate(180deg)'}}/></button>
      {hosts.map(h=><button key={h.id} title={'Ver '+h.name}
        onClick={()=>[...board.current.querySelectorAll('[data-rack]')].find(el=>el.dataset.rack===h.id).scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'})}>{h.name}</button>)}
      <button className="icon" title="Hosts siguientes" onClick={()=>step(1)}><CaretRight/></button>
    </div>
  </>;
}
