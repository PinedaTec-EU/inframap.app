import React,{Fragment,useEffect,useState} from 'react';
import {Monitor,PlugsConnected,BracketsCurly,HardDrives,GitBranch,Globe,ArrowLeft,ArrowsClockwise,Robot,User,UserCircleDashed,Cpu,Moon,Sun,ClockCounterClockwise} from '@phosphor-icons/react';
import {PortalBrand} from './Brand.jsx';
import {portalFetch} from './api.js';
import {categoryLabels} from './mapPresentation.js';
import './audit.css';

const icons={Usuario:User,Agente:Robot,Sistema:Cpu,Desconocido:UserCircleDashed};
const channels={Portal:Monitor,MCP:PlugsConnected,API:BracketsCurly,Servidor:HardDrives,'CI/CD':GitBranch};
const sources={credential:'Verificado por credencial',declared:'Declarado',resource:'Recurso afectado'};
const fields={kind:'Tipo de actor',agent:'Agente',repository:'Repositorio',channel:'Canal',result:'Resultado'};
const localDay=date=>new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10);
function Details({event:e}) {
  const value=v=>e.instance?categoryLabels[v]??v:v;
  return <div className="audit-detail">
    <section><strong>Identidad del evento</strong><p>{e.actor} · {e.kind}</p>
      <p>{new Date(e.at).toLocaleString('es-ES',{dateStyle:'medium',timeStyle:'long'})}</p>
      {e.agent&&<p>Agente declarado · {e.agent}</p>}
      {e.permission&&<p>Permiso · {e.permission}</p>}
      {e.repository&&<p>{e.repository} · {sources[e.repositorySource]??'Origen desconocido'}</p>}
      <code>#{e.id} · {e.channel}</code></section>
    <section><strong>{e.instance?'Cambio de categoría':e.action}</strong>
      <p>{e.resource}</p>{e.from&&<p>Antes · {value(e.from)}</p>}{e.to&&<p>Después · <b>{value(e.to)}</b></p>}</section>
    <section><strong>Traza</strong>
      <p>{e.result} {e.status&&'· HTTP '+e.status}</p>
      {e.revision!=null&&<p>Revisión {e.revision}</p>}
      {e.requestId&&<p>Solicitud · <code>{e.requestId}</code></p>}
      {e.run&&<p>Ejecución {e.run}</p>}
      {e.commit&&<code>Commit declarado · {e.commit}</code>}
      {e.instance&&<p>{e.instance}</p>}</section>
  </div>;
}

export function Audit({back,theme,setTheme}) {
  const [rows,setRows]=useState([]),[cursor,setCursor]=useState(null),[busy,setBusy]=useState(true);
  const [error,setError]=useState(''),[selected,select]=useState(null),[filters,set]=useState({});
  async function load(before) {
    setBusy(true);setError('');
    try {
      const res=await portalFetch('/api/audit'+(before?'?before='+before:''));
      if(!res.ok)throw Error();
      const data=await res.json();
      setRows(old=>before?[...old,...data.events]:data.events);
      setCursor(data.before);
    } catch {setError('No se pudo consultar la auditoría.');}
    finally {setBusy(false);}
  }
  useEffect(()=>{load();},[]);
  const input=k=>({value:filters[k]??'',onChange:e=>set({...filters,[k]:e.target.value})});
  const visible=rows.filter(e=>Object.keys(fields).every(k=>!filters[k]||filters[k]===e[k])
    &&(!filters.date||localDay(new Date(e.at))===filters.date)
    &&Object.values(e).join(' ').toLowerCase().includes((filters.q??'').trim().toLowerCase()));
  return <>
    <header className="top"><PortalBrand/><div className="top-actions">
      <button title="Cambiar tema" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun/>:<Moon/>}</button>
      <a href={back}><ArrowLeft/> Volver al mapa</a>
    </div></header>
    <main className="audit">
      <div className="audit-title"><h1>Auditoría</h1><button disabled={busy} onClick={()=>load()}><ArrowsClockwise/> Actualizar</button></div>
      <p>Accesos y cambios en Infra Map · Hora local · {visible.length} de {rows.length} eventos cargados</p>
      <div className="audit-filters">
        <label>Buscar<input type="search" placeholder="Actor, recurso, acción…" {...input('q')}/></label>
        <label>Fecha<input type="date" {...input('date')}/></label>
        {Object.entries(fields).map(([k,title])=><label key={k}>{title}<select {...input(k)}><option value="">Todos</option>
          {[...new Set([...rows.map(e=>e[k]),filters[k]].filter(Boolean))].sort().map(v=><option key={v}>{v}</option>)}</select></label>)}
        <button onClick={()=>set({})}>Limpiar</button>
      </div>
      {error&&<p role="alert">{error}</p>}
      <div className="audit-scroll"><table aria-label="Eventos de auditoría"><thead><tr>
        {['Fecha y hora ↓','Actor','Repositorio','Canal','Acción','Recurso','Resultado'].map(t=><th key={t}>{t}</th>)}
      </tr></thead><tbody>
        {visible.map(e=>{
          const Channel=Object.hasOwn(channels,e.channel)?channels[e.channel]:Globe;
          const Icon=icons[e.kind]??UserCircleDashed,open=e.id===selected,date=new Date(e.at);
          return <Fragment key={e.id}>
            <tr className={'event'+(open?' chosen':'')} onClick={()=>select(open?null:e.id)}>
              <td><button aria-expanded={open} aria-label={'Detalle del evento '+e.id}><time dateTime={e.at}>{date.toLocaleDateString('es-ES')} · {date.toLocaleTimeString('es-ES')}</time></button></td>
              <td><span className="actor"><small data-kind={e.kind}><Icon/> {e.kind}</small> {e.agent?<span>{e.agent}<small className="origin">Declarado</small></span>:e.actor}</span></td>
              <td>{e.repository?<>{e.repository}<small className="origin">{sources[e.repositorySource]??'Origen desconocido'}</small></>:'—'}</td>
              <td><span className="channel"><Channel aria-hidden="true"/>{e.channel}</span></td><td>{e.action}</td><td>{e.resource}</td>
              <td><span className={['Correcto','Duplicado'].includes(e.result)?'success':'failure'}>{e.result}</span></td>
            </tr>
            {open&&<tr className="chosen"><td colSpan={7}><Details event={e}/></td></tr>}
          </Fragment>;
        })}
      </tbody></table></div>
      {busy?<p role="status">Cargando eventos…</p>:!visible.length&&!error&&<p>Sin coincidencias entre los eventos cargados.</p>}
      {cursor&&<button disabled={busy} onClick={()=>load(cursor)}><ClockCounterClockwise/> Cargar anteriores</button>}
    </main>
  </>;
}
