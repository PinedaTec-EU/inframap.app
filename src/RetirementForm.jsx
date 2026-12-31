import React from 'react';
import {Switch} from './Switch.jsx';
import {Trash,Warning} from '@phosphor-icons/react';
import {needsImpactReview,retirementImpact} from '../server/retirementImpact.mjs';

export function RetirementForm({modal,snapshot,hostName,close,review,save}) {
  const {group,reason} = modal;
  const service={name:group.name,host:group.items[0].host};
  const impacts=group.items.map(item=>retirementImpact(snapshot,item.id));
  const impact=Object.fromEntries(['consumers','dependencies','routes'].map(key=>
    [key,[...new Set(impacts.flatMap(entry=>entry[key]))]]));
  const reviewRequired = needsImpactReview(impact);
  const isReview = modal.type==='retire-impact';
  const label = id => {
    const item = snapshot.services.find(service=>service.id===id);
    return item ? item.name+' · '+hostName(item.host) : id;
  };
  if (isReview) return <form onSubmit={event=>{
    event.preventDefault();
    if (event.currentTarget.elements.impact.checked) save(group,reason,snapshot.generatedAt);
  }}>
    <p className="retirement"><Warning size={18}/> <strong>{service.name} · {hostName(service.host)}</strong> tiene conexiones registradas.</p>
    {impact.consumers.length>0 && <><h3>Servicios que lo usan</h3><ul>{impact.consumers.map(id=><li key={id}>{label(id)}</li>)}</ul></>}
    {impact.dependencies.length>0 && <><h3>Servicios de los que depende</h3><ul>{impact.dependencies.map(id=><li key={id}>{label(id)}</li>)}</ul></>}
    {impact.routes.length>0 && <><h3>Rutas afectadas</h3><ul>{impact.routes.map(({from,to,via})=><li key={from+via+to}>{[from,via,to].filter(Boolean).map(label).join(" → ")}</li>)}</ul></>}
    {/mongodb|postgres|database|redis|mysql/i.test(group.items.map(s=>s.name).join(" "))
      ? <p className="risk"><strong>Riesgo de pérdida de datos.</strong> La retirada interrumpiría el acceso de los consumidores. Si se elimina el almacenamiento sin una migración o una copia recuperable, podrían perderse datos de forma permanente.</p>
      : <p className="risk"><strong>Riesgo de interrupción.</strong> La retirada puede dejar sin servicio a los consumidores o rutas indicados.</p>}
    <p className="reason">Motivo: {reason}</p>
    <Switch className="impact-check" name="impact" required>He revisado las conexiones y acepto guardar la retirada proyectada.</Switch>
    <div className="dialog-actions"><button type="button" onClick={()=>review({type:'retire',group,reason})}>Volver</button><button type="button" autoFocus onClick={close}>Cancelar</button>
      <button type="submit" className="danger"><Trash size={17}/> Confirmar impacto y guardar</button></div>
  </form>;
  return <form onSubmit={event=>{
    event.preventDefault();
    const field=event.currentTarget.elements.reason;
    const value=field.value.trim();
    if (!value) {
      field.setCustomValidity('Indica el motivo de la retirada');
      field.reportValidity();
      return;
    }
    if (reviewRequired) review({type:'retire-impact',group,reason:value});
    else save(group,value);
  }}>
    <p>¿Proyectar la retirada de <strong>{service.name}</strong> en <strong>{hostName(service.host)}</strong>?</p>
    {group.items.length>1&&<ul>{group.items.map(item=><li key={item.id}>{item.name}</li>)}</ul>}
    <label>Motivo de la retirada<textarea name="reason" required maxLength={512} rows={3} defaultValue={reason} onChange={event=>event.target.setCustomValidity('')}/></label>
    <div className="dialog-actions"><button type="button" autoFocus onClick={close}>Cancelar</button>
      <button type="submit" className="danger">{reviewRequired?'Confirmar y revisar impacto':'Guardar retirada proyectada'}</button></div>
  </form>;
}
