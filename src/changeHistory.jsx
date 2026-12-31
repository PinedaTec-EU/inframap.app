import {plannedKind} from './workspace.js';
import React from 'react';
import {ClockCounterClockwise} from '@phosphor-icons/react';

export function changeLabel(change,services) {
  const name = change.name ?? services.find(service=>service.id===change.service)?.name ?? change.service;
  const verbs = {remove:plannedKind(change)==='deletion'?'Eliminar':'Retirar',move:'Mover',edit:'Editar',host:'Añadir host',new:'Añadir'};
  return verbs[change.type]+' '+name;
}

export function ChangeHistory({events,services,hostName}) {
  return <section className="draft history">
    <h2><ClockCounterClockwise size={23}/> Historial de cambios</h2>
    {events.length ? <ol>{[...events].reverse().map(({revision,at,action,change}, index)=>
      <li key={revision+'-'+index}>
        <strong>{changeLabel(change,services)} · {hostName(change.host)}</strong>
        <span>{action} · {change.status}</span>
        {change.reason && <span className="reason">Motivo: {change.reason}</span>}
        <time dateTime={at}>{new Date(at).toLocaleString('es-ES')}</time>
      </li>
    )}</ol> : <p className="empty">Los cambios guardados a partir de ahora aparecerán aquí.</p>}
  </section>;
}
