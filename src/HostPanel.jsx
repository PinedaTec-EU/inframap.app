import React,{useState} from 'react';
import {ArrowLeft,ArrowRight,Check} from '@phosphor-icons/react';
import {HostDetails} from './topology.jsx';
import {catalog,categories,results} from './imageCatalog.js';

const tabs=['Resumen','Red','Runner','Observabilidad','Roles','Imagen'];

// Quadrants of the approved illustration sheet, independent of host assignments.
const artwork={Red:'left top',Runner:'right top',Observabilidad:'left bottom',Roles:'right bottom'};

export function HostPanel({host,order,children,chooseImage,close}) {
  const [tab,setTab]=useState('Resumen');
  const [query,search]=useState('');
  const [category,filter]=useState('');
  const [page,go]=useState(0);
  const [pending,pick]=useState(null);
  const [saving,busy]=useState(false);
  const [message,notify]=useState('');
  const current=catalog.find(item=>item.id===host.image)??catalog.find(item=>item.id==='original');
  const library=tab==='Imagen';
  const {images,total}=results(catalog,query,category,page);
  function show(next){
    setTab(next);
    notify('');
    pick(null);
  }
  async function apply(){
    busy(true);
    notify('Guardando…');
    try {
      await chooseImage(host.id,pending.id);
      show('Resumen');
      notify('Imagen guardada');
    } catch {
      notify('No se pudo guardar la imagen. Inténtalo de nuevo.');
    } finally {busy(false);}
  }
  return <>
    <div className="host-tabs" role="group" aria-label="Secciones del host">
      {tabs.map(name=><button key={name} disabled={saving} aria-pressed={tab===name}
        onClick={()=>{if(tab!==name) show(name)}}>{name}</button>)}
    </div>
    <div className="host-body" key={tab}>
      {artwork[tab]?<aside className="host-context" aria-hidden="true">
        <div style={{backgroundPosition:artwork[tab]}}/>
      </aside>:<aside>
        <h3>Imagen actual</h3>
        <img src={current.src} alt=""/>{current.label}
        {!library&&order}
      </aside>}
      <div className={artwork[tab]?'host-info contextual':'host-info'}>
        {library?<section className="library">
          <h3>Biblioteca de imágenes</h3>
          <div className="filters">
            <input type="search" aria-label="Buscar imagen" placeholder="Buscar por nombre o etiqueta"
              value={query} onChange={e=>{search(e.target.value);go(0)}}/>
            <select aria-label="Categoría" value={category} onChange={e=>{filter(e.target.value);go(0)}}>
              <option value="">Todas las categorías</option>
              {categories.map(name=><option key={name}>{name}</option>)}
            </select>
          </div>
          <div className="host-images" role="group" aria-label="Imagen del host">
            {images.map(item=>{
              const selected=(pending??current).id===item.id;
              return <button key={item.id} aria-pressed={selected} disabled={saving}
                onClick={()=>{pick(item);notify('')}}>
                <img src={item.src} alt="" loading="lazy"/>{item.label}{selected&&<Check aria-hidden/>}
              </button>;
            })}
          </div>
          {total?<div className="pages">
            <small>{page*10+1}–{page*10+images.length} de {total}</small>
            <button aria-label="Anterior" disabled={!page} onClick={()=>go(page-1)}><ArrowLeft/></button>
            <span>{page+1} / {Math.ceil(total/10)}</span>
            <button aria-label="Siguiente" disabled={(page+1)*10>=total} onClick={()=>go(page+1)}><ArrowRight/></button>
          </div>:<p>Sin resultados. Prueba otro nombre o categoría.</p>}
        </section>:tab==='Roles'?<section><h3>Roles del host</h3>{children}</section>:<HostDetails host={host} tab={tab}/>}
      </div>
    </div>
    <footer>
      <small role="status">{message||(pending?'Selección · '+pending.label:'')}</small>
      {library?<><button disabled={saving} onClick={()=>show('Resumen')}>Cancelar</button>
        <button className="primary" disabled={saving||!pending||pending.id===current.id} onClick={apply}>Aplicar imagen</button>
      </>:<button onClick={close}>Cerrar</button>}
    </footer>
  </>;
}
