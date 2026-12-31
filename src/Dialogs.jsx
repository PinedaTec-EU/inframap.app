import {iconGroups,serviceIcons} from '../server/serviceIcons.mjs';
import {ServiceIcon} from './ServiceIcon.jsx';
import {HostPanel} from './HostPanel.jsx';
import {embeddedStorage} from './mapPresentation.js';
import React,{useEffect,useRef} from 'react';
import {ArrowLeft,ArrowRight,ArrowsLeftRight,Graph,Trash,X,PencilSimple} from '@phosphor-icons/react';
import {DeploymentEvidence} from './DeploymentEvidence.jsx';
import {ServiceRelations} from './topology.jsx';
import {ChangeHistory,changeLabel} from './changeHistory.jsx';
import {RetirementForm} from './RetirementForm.jsx';
import {CaptureDialog,HostRoles} from './MapTools.jsx';
import {batches,projected} from './workspace.js';

function IconPicker({service}) {
  const [icon,setIcon]=React.useState(service?.serviceIcon??'auto');
  return <label>Icono del servicio
    <span className="icon-picker">
      <ServiceIcon service={{name:'',...service,serviceIcon:icon}}/>
      <select name="serviceIcon" value={icon} onChange={event=>setIcon(event.target.value)}>
        <option value="auto">Automático</option>
        {Object.entries(iconGroups).map(([title,keys])=><optgroup key={title} label={title}>
          {keys.map(key=><option key={key} value={key}>{serviceIcons[key]}</option>)}
        </optgroup>)}
      </select>
    </span>
  </label>;
}

function Review({changes,setChanges,draftStatus,history,services,hostName,undo}) {
  const update=(before,status)=>setChanges(old=>old.map(c=>before.includes(c.status)?{...c,status}:c));
  return <>
    <p role="status">{draftStatus}</p>
    {!changes.length && <p>Todavía no hay cambios.</p>}
    {batches(changes).map(batch=><section key={batch[0].id} className="draft-batch">
      <button onClick={()=>undo(batch)}>Deshacer</button>
      {batch.map(c=><div key={c.id}>
        <strong>{changeLabel(c,services)}</strong>
        <small>{c.type==='move'?hostName(services.find(s=>s.id===c.service)?.host)+' → ':''}{hostName(c.host)} · {c.status}</small>
        {c.reason && <small>Motivo: {c.reason}</small>}
      </div>)}
    </section>)}
    {!!changes.length&&<details><summary>Simulación de envío y confirmación</summary>
      <button disabled={!changes.some(c=>['Borrador','Retirada proyectada'].includes(c.status))}
        onClick={()=>update(['Borrador','Retirada proyectada'],'Pendiente de confirmación')}>Simular envío</button>
      <button disabled={!changes.some(c=>c.status==='Pendiente de confirmación')}
        onClick={()=>update(['Pendiente de confirmación'],'Confirmado en demo')}>Simular confirmación</button>
    </details>}
    <DeploymentEvidence/>
    <ChangeHistory events={history} services={services} hostName={hostName}/>
  </>;
}

const titles={host:'Nuevo host',new:'Nuevo servicio',edit:'Editar servicio',retire:'Planear retirada',
  'retire-impact':'Revisar impacto de la retirada',move:'Planear traslado',review:'Revisar cambios',
  capture:'Capturar mapa',create:'Añadir al borrador',relations:'Detalles y relaciones'};

export function Dialogs({modal,open,chooseImage,hosts,hostName,snapshot,services,select,move,reorder,add,retire,
  preferences,save,status,theme,shown,graph,review}){
  const dialog=useRef();
  const {type,group,host}=modal;
  const original=modal.service??group?.items[0];
  const service=type==='edit'
    ? projected([original],review.changes.filter(change=>change.type==='edit'))[0]
    : original;
  const close=()=>open(null);
  const title=titles[type]??host?.name??group?.name;
  const index=hosts.findIndex(h=>h.id===host?.id);
  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  const submit=event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    const name=data.get('name')?.trim();
    if(type==='move') {move(group,data.get('host'));close();return;}
    if(!name||type==='host'&&hosts.some(h=>h.name.toLowerCase()===name.toLowerCase())){
      form.elements.name.setCustomValidity(!name?'Indica un nombre':'Este host ya existe');
      form.reportValidity();return;
    }
    add({type,name,host:type==='host'?crypto.randomUUID():data.get('host'),version:data.get('version')??'',
      ...(data.has('serviceIcon')?{serviceIcon:data.get('serviceIcon')}:{}),
      ...(service?{service:service.id,icon:service.icon??undefined}:{})});
    close();
  };
  return <dialog ref={dialog} className={'dialog '+type} aria-label={title} onCancel={close}
    onClick={e=>{if(e.target===dialog.current)close()}}>
    <div>
      <header><h2>{title}</h2><button className="icon" aria-label="Cerrar" onClick={close}><X/></button></header>
      {type==='review'&&<Review {...review} services={services} hostName={hostName}/>}
      {type==='capture'&&<CaptureDialog hosts={hosts} services={shown} selection={graph} preferences={preferences} theme={theme} close={close}/>}
      {type==='create'&&<div className="actions">
        <button onClick={()=>open({type:'new'})}>Nuevo servicio</button>
        <button onClick={()=>open({type:'host'})}>Nuevo host</button>
      </div>}
      {type==='details'&&<HostPanel key={host.id} host={hosts[index]??host} chooseImage={chooseImage} close={close}
        order={<div className="dialog-actions">
          <button disabled={!index} onClick={()=>reorder(host.id,hosts[index-1].id)}><ArrowLeft/> Izquierda</button>
          <button disabled={index===hosts.length-1} onClick={()=>reorder(host.id,hosts[index+1].id)}>Derecha <ArrowRight/></button>
        </div>}>
        <HostRoles roles={preferences.roles[host.id]??[]} save={roles=>save({...preferences,roles:{...preferences.roles,[host.id]:roles}})}/>
        <small role="status">{status}</small>
      </HostPanel>}
      {type==='relations'&&<>
        <p>{service.name} · {service.version} · {service.state}</p>
        {embeddedStorage(service) && <p>Almacenamiento · {embeddedStorage(service)}</p>}
        <ServiceRelations id={service.id} routes={graph.routes} dependencies={graph.edges} services={shown} hostName={hostName}
          select={id=>{if(id)select(shown.find(s=>s.id===id)); close()}}/>
        {service.type!=='new'&&<button onClick={()=>open({type:'edit',service:services.find(s=>s.id===service.id)})}><PencilSimple/> Editar</button>}
      </>}
      {type==='actions'&&<div className="actions">
        <p>{hostName(service.host)} · {group.items.length===1?service.state:group.items.length+' servicios'}</p>
        <button onClick={()=>{select(service);close()}}><Graph/> Ver grafo</button>
        <button onClick={()=>open({...modal,type:'move'})}><ArrowsLeftRight/> Planear traslado</button>
        {group.items.length===1&&<button onClick={()=>open({...modal,type:'edit'})}><PencilSimple/> Editar servicio</button>}
        <button className="danger" onClick={()=>open({...modal,type:'retire'})}><Trash/> Planear retirada</button>
      </div>}
      {['retire','retire-impact'].includes(type)&&<RetirementForm modal={modal} snapshot={snapshot}
        hostName={hostName} review={open} close={close} save={(...args)=>{retire(...args);close()}}/>}
      {['new','host','edit','move'].includes(type)&&<form onSubmit={submit}>
        {type==='move'?<>
          <strong>{group.name} · {hostName(service.host)}</strong>
          {group.items.length>1&&<ul>{group.items.map(s=><li key={s.id}>{s.name}</li>)}</ul>}
        </>:<>
          <label>Nombre<input name="name" required maxLength={512} defaultValue={service?.name} onChange={e=>e.target.setCustomValidity('')}/></label>
          {type!=='host'&&<IconPicker service={service}/>}
          {type!=='host'&&<label>Versión<input name="version" required maxLength={512} defaultValue={service?.version}/></label>}
        </>}
        {type!=='host'&&<label>Host de destino<select name="host" required defaultValue={type==='edit'?service?.host:undefined}>
          {hosts.filter(h=>type!=='move'||h.id!==service.host).map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
        </select></label>}
        <div className="dialog-actions"><button type="button" onClick={close}>Cancelar</button><button className="primary">Guardar en borrador</button></div>
      </form>}
    </div>
  </dialog>;
}
