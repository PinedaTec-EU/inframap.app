import React from 'react';
import {ArrowRight,ArrowSquareOut,Broadcast,GitFork,Pulse,X} from '@phosphor-icons/react';

export const isGateway = service => /gateway(?:[ _]|$)/i.test(service.name);
export const routesFor = (routes,id) => routes.filter(route => [route.from,route.via,route.to].includes(id));

export function HostSignals({host}) {
  const net = host.tailscale?.state ?? 'Sin verificar';
  const telemetry = host.observability ?? [];
  const metrics = telemetry.some(item => item.state === 'Documentado como activo');
  return <span className="host-signals">
    <span className={net === 'En línea' ? 'signal-up' : 'signal-unknown'} role="img" aria-label={'Tailscale: '+net} title={'Tailscale: '+net}><Broadcast size={17}/></span>
    <span className={metrics ? 'signal-up' : 'signal-unknown'} role="img" aria-label={'Observabilidad: '+telemetry.length+' componentes inventariados'} title={telemetry.map(item=>item.name).join('\n') || 'Observabilidad sin verificar'}><Pulse size={17}/></span>
  </span>;
}

export function HostDetails({host,tab}) {
  const hardware = host.hardware;
  const fields = tab==='Resumen' ? [
    ['Sistema operativo',host.os ?? 'Sin verificar'],
    ['Runtime',host.runtime],
    ['Origen',host.source?.path ?? 'Borrador'],
  ] : tab==='Runner' ? [
    ['Runner',host.runner ?? 'Sin verificar'],
    ['Etiquetas del runner',host.runnerLabels?.join(', ') || '—'],
  ] : [
    ['Tailscale',host.tailscale?.state ?? 'Sin verificar'],
    ['Tailscale observado',host.tailscale?.observedAt ? new Date(host.tailscale.observedAt).toLocaleString('es-ES') : '—'],
  ];
  return <>
    {tab==='Resumen'&&<section className="hardware">
      <h3>Hardware</h3>
      <small>Última actualización · {hardware?.observedAt
        ? <time dateTime={hardware.observedAt}>{new Date(hardware.observedAt).toLocaleString('es-ES',{
            dateStyle:'medium',timeStyle:'short'
          })}</time>
        : hardware?.observedDate
          ? <time dateTime={hardware.observedDate}>{new Date(hardware.observedDate).toLocaleDateString('es-ES',{dateStyle:'medium',timeZone:'UTC'})}</time>
          : 'Sin fecha verificada'}</small>
      {hardware ? <>
        <dl>
          <div><dt>CPU</dt><dd>{hardware.cpu ?? 'Sin verificar'}</dd></div>
          <div><dt>Núcleos</dt><dd>{hardware.cores ?? 'Sin verificar'}</dd></div>
          <div><dt>Hilos lógicos</dt><dd>{hardware.threads ?? 'Sin verificar'}</dd></div>
          <div><dt>Memoria RAM</dt><dd>{hardware.memory ?? 'Sin verificar'}</dd></div>
          {hardware.initialMemory && <div><dt>RAM documentada</dt><dd>{hardware.initialMemory}</dd></div>}
          {[['GPU',hardware.gpus],['Discos',hardware.disks]].map(([label,devices])=>
            <div key={label}><dt>{label}</dt><dd>{devices?.length
              ? devices.map((device,i)=><p key={i}>{device}</p>)
              : 'Sin verificar'}</dd></div>)}
        </dl>
        <small>{hardware.source}</small>
      </> : <p className="muted">Hardware pendiente de inventariar.</p>}
    </section>}
    {tab!=='Observabilidad'&&<section><h3>{tab==='Resumen'?'Sistema':tab==='Red'?'Conectividad de red':'Runner de GitHub Actions'}</h3>
    <dl>{fields.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></section>}
    {tab==='Observabilidad'&&<section><h3>Componentes de observabilidad</h3>
    {host.observability?.length
      ? <ul className="telemetry">{host.observability.map(item=><li key={item.name} title={item.source?.path}><strong>{item.name}</strong><small>{item.state}</small></li>)}</ul>
      : <p className="muted">Sin componentes verificados en el inventario.</p>}
    </section>}
  </>;
}

export function ServiceRelations({id,routes,dependencies,services,hostName,select}) {
  const find = id => services.find(service=>service.id===id);
  const related = routesFor(routes,id);
  const consumers = dependencies.filter(edge=>edge.to===id);
  const targets = dependencies.filter(edge=>edge.from===id);
  const selected = find(id);
  const domains = [...new Map(related.flatMap(route=>route.domains ?? []).map(domain=>[domain.host,domain])).values()];
  function endpoint(id) {
    const service = find(id);
    return <button aria-pressed={id===selected?.id} onClick={()=>select(id)}>
      {service?.name ?? id} <small>{hostName(service?.host)}</small>
    </button>;
  }
  return <section className="route-panel relations-panel" aria-label="Relaciones del servicio">
    <header><GitFork size={21}/><strong>{selected?.name} · {hostName(selected?.host)}</strong><button className="icon-btn" aria-label="Cerrar relaciones" onClick={()=>select(null)}><X size={20}/></button></header>
    {domains.length>0 && <section className="gateway-domains" aria-label="Dominios del gateway">
      <h2>Dominios del gateway</h2>
      <ul>{domains.map(domain=><li key={domain.host}>
        <a href={'https://'+domain.host+'/'} target="_blank" rel="noopener noreferrer">{domain.host}<ArrowSquareOut size={15}/></a>
        <small title={new Date(domain.observedAt).toLocaleString('es-ES')}>{domain.scope} · {domain.dns}</small>
        {domain.registry && <small>{domain.registry}</small>}
      </li>)}</ul>
    </section>}
    <div className="relation-groups">
      <section><h2>Lo usan</h2>
        {consumers.length ? <ul>{consumers.map(edge=><li key={edge.from}>{endpoint(edge.from)} <small>{edge.repository}</small></li>)}</ul>
          : <p className="muted">Sin consumidores registrados para esta instancia.</p>}
      </section>
      {targets.length>0 && <section><h2>Usa</h2><ul>{targets.map(edge=><li key={edge.to}>{endpoint(edge.to)}</li>)}</ul></section>}
      {(related.length>0 || isGateway(selected)) && <section><h2>Rutas</h2>
        {related.length===0 && <p className="muted">Sin rutas registradas para este gateway.</p>}
        {related.map(route=><div className="route-row" key={route.from+' '+route.to}>
          <div>{endpoint(route.from)}<ArrowRight size={17}/>{route.via && <>{endpoint(route.via)}<ArrowRight size={17}/></>}{endpoint(route.to)}</div>
          <small>{route.state} · {route.source}</small>
        </div>)}
      </section>}
    </div>
  </section>;
}

export function DependencyGraph({edges,services,hostName,select}) {
  const byId = new Map(services.map(service=>[service.id,service]));
  function endpoint(id) {
    const service = byId.get(id);
    return <button onClick={()=>select(id)}>{service?.name ?? id} <small>{hostName(service?.host)}</small></button>;
  }
  return <section className="route-panel dependency-graph" aria-label="Grafo de dependencias">
    <header><GitFork size={21}/><strong>Grafo de dependencias</strong></header>
    <ul>{edges.map(edge=><li key={edge.from+' '+edge.to}>
      {endpoint(edge.from)} <span className="dependency-arrow"><ArrowRight size={17}/> usa</span> {endpoint(edge.to)}
    </li>)}</ul>
  </section>;
}
