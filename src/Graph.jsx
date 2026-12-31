import {category,embeddedStorage} from './mapPresentation.js';
import React,{useState,useEffect,useRef} from 'react';
import {ArrowLeft,ArrowsLeftRight,ArrowsOut,CaretDown,CaretRight,CaretDoubleLeft,List,Trash,DotsThree,Plus,Minus} from '@phosphor-icons/react';
import {Background,Handle,MarkerType,Position,ReactFlow,useReactFlow} from '@xyflow/react';
import {ServiceIcon} from './ServiceIcon.jsx';
import {componentName,graphGroups} from './graphGroups.js';
import {label,groups} from './workspace.js';

function Node({data}){
  const {item,host,active,select,owner}=data;
  return <>
    <Handle type="target" position={Position.Left}/>
    <button title={item.name} className={data.app?"node component-card":"node"} style={{borderColor:data.app?undefined:data.color,minHeight:data.app?data.height:undefined}} aria-pressed={active} onClick={()=>select(item)}>
      <ServiceIcon service={item}/>
      <span><strong>{owner&&owner+' · '}{data.app?componentName(item,data.app):/remote gateway proxy/i.test(item.name)?'Proxy '+item.name.split(' remote')[0].split(' ').at(-1):label(item)}</strong><small>{host}</small>{embeddedStorage(item) && <small>{embeddedStorage(item)}</small>}</span>
    </button>
    <Handle type="source" position={Position.Right}/>
  </>;
}
function Application({data}){
  const {group,folded,toggle,current}=data;
  return <div className="graph-application">
    {folded&&<Handle type="target" position={Position.Left}/>}
    <button className="app-heading" data-group={group.id} aria-expanded={!folded} aria-label={(folded?'Expandir ':'Contraer ')+group.name}
      title={group.name} onClick={event=>toggle(group.id,event.detail===0)} data-current={folded&&current}>
      <ServiceIcon service={{applicationGroup:true,app:group.id,name:group.name}}/>
      <strong>{group.name}</strong>
      {folded&&<small>{group.items.length}</small>}
      {folded?<CaretRight/>:<CaretDown/>}
    </button>
    {folded&&<Handle type="source" position={Position.Right}/>}
  </div>;
}
const nodeTypes={service:Node,application:Application};
function Tools(){
  const {zoomIn,zoomOut,fitView}=useReactFlow();
  return <div className="graph-tools">
    <button className="icon" title="Acercar" onClick={()=>zoomIn()}><Plus/></button>
    <button className="icon" title="Alejar" onClick={()=>zoomOut()}><Minus/></button>
    <button onClick={()=>fitView({padding:20,maxZoom:1.15})}><ArrowsOut/> Ajustar vista</button>
    <span>Ruta</span><span>Dependencia</span>
  </div>;
}

export default function Graph({colors,graph,selected,focus,select,inventory,hostName,hostSelect,open,back,projected,setProjected,connections,active}){
  const compact=()=>window.matchMedia('(max-width:740px)').matches;
  const [collapsed,setCollapsed]=useState(compact);
  function choose(item){select(item);if(compact())setCollapsed(true);}
  const [fold,setFold]=useState({});
  useEffect(()=>{
    const size=window.matchMedia('(max-width:740px)');
    const update=()=>setCollapsed(size.matches);
    size.addEventListener('change',update);
    return ()=>size.removeEventListener('change',update);
  },[]);
  const [closed,setClosed]=useState(new Set());
  // React Flow remounts to fit the new bounds. Keep keyboard navigation on the heading.
  const canvas=useRef(null);
  const restoreFocus=useRef(null);
  useEffect(()=>{
    const id=restoreFocus.current;
    if(!id)return;
    restoreFocus.current=null;
    const root=canvas.current;
    // Nodes mount hidden until the flow has measured and fitted them.
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(!entry.isIntersecting)continue;
        if(document.activeElement===document.body)entry.target.focus({preventScroll:true});
        observer.disconnect();
      }
    });
    const button=root.querySelector('.app-heading[data-group="'+CSS.escape(id)+'"]');
    if(button)observer.observe(button);
    return ()=>observer.disconnect();
  },[closed]);
  function toggle(id,keyboard){
    restoreFocus.current=keyboard?id:null;
    setClosed(previous=>{
      const next=new Set(previous);
      if(next.has(id))next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const {frames,cards,links}=graphGroups(graph,closed);
  const nodes=frames.map(({group,x,y,width,height,folded})=>({
    id:group.id,type:'application',position:{x,y},style:{width,height},
    data:{group,folded,toggle,current:group.items.some(item=>item.id===selected?.id)}
  }));
  for(const {item,x,y,app,height} of cards){
    const owner=!app&&item.app!==selected?.app?item.app?.split('/').at(-1):null;
    nodes.push({id:item.id,type:'service',position:{x,y},zIndex:1,
      data:{item,app,height,color:colors[category(item)],owner,host:hostName(item.host),active:item.id===selected?.id,select}});
  }
  const edges=connections?links.map(({from,to,kind},i)=>{
    const color=kind==='route'?'var(--route)':'var(--purple)';
    return {id:String(i),source:from,target:to,type:'smoothstep',
      markerEnd:{type:MarkerType.ArrowClosed,color,width:17,height:17},
      style:{stroke:color,strokeWidth:2.4,strokeDasharray:kind==='route'?'':'6 5'}};
  }):[];
  const repo=focus.length?groups(focus)[0]:null;
  const hosts=[...new Set(focus.map(s=>hostName(s.host)))];
  const editable=selected && selected.type!=='new' && active;
  return <section className={'explorer'+(collapsed?' collapsed':'')}>
    {!collapsed&&<aside>
      <header><h2>Inventario</h2><button className="icon" title="Ocultar inventario" onClick={()=>setCollapsed(true)}><CaretDoubleLeft/></button></header>
      {hostSelect}
      <div className="tree">
        {groups(inventory).map(group=>{
          const {items,name,id}=group;
          const current=items.some(s=>s.id===selected?.id);
          const expanded=fold[id]??current;
          return <div key={id} className="tree-group">
            <div className={'tree-title'+(current?' current':'')}>
              {items.length>1&&<button className="icon" aria-expanded={expanded} aria-label={'Desplegar '+name}
                onClick={()=>setFold(old=>({...old,[id]:!expanded}))}>{expanded?<CaretDown/>:<CaretRight/>}</button>}
              <button onClick={()=>{choose(items[0]);setFold(old=>({...old,[id]:true}))}}>
                <ServiceIcon service={items.length>1?{applicationGroup:true,app:id,name}:items[0]}/><strong>{name}</strong>
                <small>{items.length>1?items.length:hostName(items[0].host)}</small>
              </button>
            </div>
            {expanded && items.length>1 && <div className="tree-items">
              {items.map(item=><button key={item.id} aria-pressed={item.id===selected?.id}
                onClick={()=>choose(item)}><ServiceIcon service={item}/>{label(item)}{new Set(items.map(i=>i.host)).size>1&&<small>{hostName(item.host)}</small>}</button>)}
            </div>}
          </div>;
        })}
        {!inventory.length&&<p>No hay resultados con estos filtros.</p>}
      </div>
    </aside>}
    <section className="diagram">
      <header>
        <button className="icon" title="Volver a Hosts" onClick={back}><ArrowLeft/></button>
        <button className="icon show-tree" title="Mostrar inventario" onClick={()=>setCollapsed(false)}><List/></button>
        {selected&&<><ServiceIcon service={selected}/><h1>{repo?.name}</h1>
          <span>{hosts.join(', ')} · {focus.length} {focus.length===1?'servicio':'servicios'}</span></>}
        <div className="segments">
          <button aria-pressed={!projected} onClick={()=>setProjected(false)}>Actual</button>
          <button aria-pressed={projected} onClick={()=>setProjected(true)}>Proyectado</button>
        </div>
        {selected&&<button className="icon" title="Detalles y relaciones" onClick={()=>open({type:'relations',service:selected})}><DotsThree weight="bold"/></button>}
      </header>
      <div ref={canvas} className="canvas">
        {selected?<ReactFlow key={JSON.stringify([collapsed,nodes.map(n=>n.id)])} nodes={nodes} edges={edges}
          nodeTypes={nodeTypes} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false}
          fitView fitViewOptions={{padding:20,maxZoom:1.15}} minZoom={.12} maxZoom={2.2}
          deleteKeyCode={null} aria-label="Grafo de servicios">
          <Background color="var(--dots)" gap={20} size={1.1}/>
          <Tools/>
        </ReactFlow>:<p className="blank">{projected?'La selección no aparece en esta proyección.':'Elige un servicio del inventario o revisa las capas visibles.'}</p>}
      </div>
      {selected && <div className="graph-action">
        <ServiceIcon service={selected}/><strong>{label(selected)}</strong><span>{hostName(selected.host)}</span>
        {editable && <>
          <button onClick={()=>open({type:'move',group:groups([active],false)[0]})}><ArrowsLeftRight/> Planear traslado</button>
          <button onClick={()=>open({type:'retire',group:groups([active],false)[0]})}><Trash/> Planear retirada</button>
        </>}
      </div>}
    </section>
  </section>;
}
