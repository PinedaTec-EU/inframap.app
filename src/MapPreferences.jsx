import {ArrowLeft,ArrowCounterClockwise,Camera,ClockCounterClockwise,Code,Gear,Graph,HardDrives,MapTrifold,Monitor,Moon,Stack,Sun,X,Eyedropper} from '@phosphor-icons/react';
import {PortalBrand} from './Brand.jsx';
import {SlackPreferences} from './SlackPreferences.jsx';
import {portalFetch} from "./api.js";
import React,{useEffect,useState,useRef} from 'react';
import {Switch} from './Switch.jsx';
import {defaultPreferences} from '../server/mapPreferences.mjs';
import {categoryLabels} from './mapPresentation.js';

export function useMapPreferences() {
  const [preferences,setPreferences] = useState(null);
  const queue=useRef(Promise.resolve());
  const saved=useRef();
  const last=useRef();
  const [status,setStatus] = useState('');
  useEffect(()=>{
    portalFetch('/api/preferences').then(response=>{
      if (!response.ok) throw new Error();
      return response.json();
    }).then(value=>{
      saved.current={...defaultPreferences,...value};
      setPreferences(saved.current);
    }).catch(()=>setStatus('No se pudieron cargar las preferencias.'));
  },[]);
  function save(next) {
    last.current=next;
    setPreferences(next);
    setStatus('Guardando…');
    queue.current=queue.current.then(async()=>{
      try {
        const response=await portalFetch('/api/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(next)});
        if (!response.ok) throw new Error();
        saved.current=await response.json();
        if (last.current===next) setStatus('Preferencias guardadas');
      } catch {
        if (last.current===next) {
          setPreferences(saved.current);
          setStatus('No se pudieron guardar las preferencias.');
        }
      }
    });
    return queue.current;
  }
  return {preferences,save,status};
}

export function CaptureOptions({value,onChange}) {
  return <>
    <Switch className="preference-check" checked={value.includeGateway} onChange={event=>onChange({...value,includeGateway:event.target.checked})}>Incluir gateways</Switch>
    <Switch className="preference-check" checked={value.includeCA} onChange={event=>onChange({...value,includeCA:event.target.checked})}>Incluir autoridades certificadoras (CA)</Switch>
  </>;
}

const icons={application:Stack,backend:Code,infrastructure:HardDrives,observability:Monitor};

const examples={application:'Portal web',backend:'PostgreSQL',infrastructure:'Gateway',observability:'Prometheus'};

function Palette({colors,onChange,preview=false}){
  return <div className={preview?'sample-graph':'color-options'}>
    {Object.entries(categoryLabels).map(([key,label])=>{
      const Icon=icons[key];
      return <label key={key} style={{'--swatch':colors[key]}}>
        <Icon/>
        {preview?<span><strong>{examples[key]}</strong><small>{label}</small></span>:<strong>{label}</strong>}
        <input type="color" aria-label={label} value={colors[key]} onChange={event=>onChange(key,event.target.value)}/>
        {!preview&&<code>{colors[key]}</code>}<Eyedropper/>
      </label>;
    })}
  </div>;
}

export function PreferencesPage({preferences,save,status,onBack,theme,setTheme}) {
  const [form,setForm] = useState(preferences);
  const preview=useRef(null);
  const changeColor=(key,color)=>setForm(current=>({...current,colors:{...current.colors,[key]:color}}));
  return <>
    <header className="top">
      <PortalBrand/>
      <nav>
        <a href="#hosts"><HardDrives/> Hosts</a>
        <a href="#grafo"><Graph/> Grafo</a>
        <a href="#auditoria"><ClockCounterClockwise/> Auditoría</a>
      </nav>
      <div className="top-actions">
        <button className="icon" title={theme==='dark'?'Tema claro':'Tema oscuro'} onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun/>:<Moon/>}</button>
        <Gear className="settings-current" aria-label="Preferencias" aria-current="page"/>
      </div>
    </header>
    <main className="preferences-page">
      <div className="settings-title"><button onClick={onBack}><ArrowLeft/> Volver al mapa</button><h1>Preferencias</h1></div>
      <form className="settings-panel" onSubmit={event=>{event.preventDefault();save(form);}}>
        <header><MapTrifold/><div><h2>Mapa y captura</h2><p>Colores del mapa y opciones de captura.</p></div></header>
        <section>
          <h3>Colores del mapa</h3>
          <Palette colors={form.colors} onChange={changeColor}/>
          <div className="palette-actions">
            <button type="button" onClick={()=>setForm({...form,colors:defaultPreferences.colors})}><ArrowCounterClockwise/> Restaurar colores</button>
            <button type="button" aria-haspopup="dialog" onClick={()=>preview.current.showModal()}><Graph/> Vista previa del grafo</button>
          </div>
        </section>
        <section><h3><Camera/> Captura</h3><CaptureOptions value={form} onChange={setForm}/></section>
        <button className="primary" type="submit" disabled={status==='Guardando…'}>Guardar preferencias</button>
        <span role="status">{form===preferences||status?.startsWith('No se')?status:''}</span>
      </form>
      <SlackPreferences/>
      <dialog className="graph-preview" ref={preview} aria-labelledby="preview-title"
        onClick={event=>{if(event.target===preview.current)preview.current.close();}}>
        <div>
          <header><h2 id="preview-title">Vista previa del grafo</h2>
            <button className="icon" aria-label="Cerrar vista previa" onClick={()=>preview.current.close()}><X/></button>
          </header>
          <p>Selecciona un nodo para cambiar su color en este ejemplo.</p>
          <Palette colors={form.colors} onChange={changeColor} preview/>
          <small>Los cambios se aplicarán al guardar las preferencias.</small>
        </div>
      </dialog>
    </main>
  </>;
}
