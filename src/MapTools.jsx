import React,{useState} from 'react';
import {CaptureOptions} from './MapPreferences.jsx';
import {captureData,downloadMap} from './captureMap.js';

export function CaptureDialog({hosts,services,selection,preferences,theme,close}) {
  const [options,setOptions]=useState(preferences);
  const scene=captureData({hosts,services,selection,options});
  return <>
    <CaptureOptions value={options} onChange={setOptions}/>
    <p>Solo hosts involucrados, incluidos los que quedan fuera de pantalla.</p>
    {scene.columns.length ? <ul aria-label="Hosts incluidos">{scene.columns.map(column=><li key={column.id}>{column.name} · {column.nodes.length} nodos</li>)}</ul> : <p>La selección no contiene nodos con estas opciones.</p>}
    <div className="dialog-actions"><button onClick={close}>Cerrar</button><button className="primary" disabled={!scene.columns.length} onClick={()=>downloadMap(scene,preferences.colors,theme)}>Descargar PNG</button></div>
  </>;
}

export function HostRoles({roles,save}) {
  const [value,setValue]=useState(roles.join(', '));
  return <form className="host-roles" onSubmit={event=>{
    event.preventDefault();
    save([...new Set(value.split(',').map(role=>role.trim()).filter(Boolean))]);
  }}>
    <label>Roles asignados<input value={value} onChange={event=>setValue(event.target.value)} placeholder="Gateway, DNS, backend" maxLength={456}/></label>
    <small>Separa los roles con comas.</small> <button className="primary" type="submit">Guardar roles</button>
  </form>;
}
