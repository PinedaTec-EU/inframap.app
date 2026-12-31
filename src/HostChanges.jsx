import React,{useEffect,useId,useState} from 'react';
import {createPortal} from 'react-dom';
import {Archive,Trash} from '@phosphor-icons/react';

const kinds=[
  {id:'retirement',Icon:Archive,label:'Retirada prevista'},
  {id:'deletion',Icon:Trash,label:'Delete previsto'}
];

export function HostCounters({host,counts,active,toggle}){
  return <div className="host-counts" onPointerDown={e=>e.stopPropagation()}>
    {kinds.map(({id,Icon,label})=><button key={id} className={id}
      disabled={!counts[id]} aria-pressed={active===id}
      aria-label={label+' en '+host+': '+counts[id]} title={label+' · '+host}
      onClick={()=>toggle(active===id?null:id)}><Icon/>{counts[id]}</button>)}
  </div>;
}

function Reason({kind,entries}){
  const {id,Icon,label}=kind;
  const tooltip=useId();
  const [anchor,setAnchor]=useState(null);
  const reasons=[...new Set(entries.map(c=>c.reason?.trim()||'Sin motivo registrado'))].join(' · ');
  function show(e){setAnchor(e.currentTarget.getBoundingClientRect())}
  function hide(){setAnchor(null)}
  useEffect(()=>{
    if(!anchor)return;
    window.addEventListener('scroll',hide,true);
    return ()=>window.removeEventListener('scroll',hide,true);
  },[anchor]);
  const above=anchor?.top>window.innerHeight/2;
  return <button className={'change-marker '+id} aria-label={label} aria-describedby={anchor?tooltip:undefined}
    onPointerDown={e=>e.stopPropagation()} onPointerEnter={show} onPointerLeave={hide}
    onFocus={show} onBlur={hide} onClick={show} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();hide()}}}>
    <Icon/>
    {anchor&&createPortal(<div role="tooltip" id={tooltip} className="change-reason"
      style={{left:Math.max(8,Math.min(anchor.left-140,window.innerWidth-328)),
        ...(above?{bottom:window.innerHeight-anchor.top+6}:{top:anchor.bottom+6})}}>
      <strong>{label}</strong>{reasons}</div>,document.body)}
  </button>;
}

export function ChangeMarkers({entries}){
  return kinds.map(kind=>{
    const matching=entries.filter(c=>c.kind===kind.id);
    return matching.length?<Reason key={kind.id} kind={kind} entries={matching}/>:null;
  });
}
