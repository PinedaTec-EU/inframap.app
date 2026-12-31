import React from 'react';
import {category} from './mapPresentation.js';
import {
  GitFork,
  Globe,PlugsConnected,GearSix,AppWindow,DeviceMobile,TreeView,Brain,BookOpen,ChartBar,Gauge,Cube,
  Database,Queue,Lightning,HardDrives,Broadcast,Waves,MagnifyingGlass,CloudArrowUp,Folder,
  Network,Envelope,GlobeHemisphereWest,ArrowsLeftRight,Path,TreeStructure,WebhooksLogo,
  Vault,IdentificationCard,Key,Certificate,ShieldCheck,LockKey,
  Pulse,Cpu,Clock,Scroll,ChartLineUp,Bell,Package,ShippingContainer,Graph,FlowArrow,GitBranch,TerminalWindow,
} from '@phosphor-icons/react';
import {resolveIcon} from '../server/serviceIcons.mjs';

const glyphs={
  portal:Globe,
  api:PlugsConnected,
  worker:GearSix,
  database:Database,
  queue:Queue,
  cache:Lightning,
  gateway:Network,
  mail:Envelope,
  storage:HardDrives,
  monitoring:Pulse,
  service:Cube,
  dns:GlobeHemisphereWest,
  vault:Vault,
  identity:IdentificationCard,
  auth:Key,
  certificate:Certificate,
  firewall:ShieldCheck,
  vpn:LockKey,
  proxy:ArrowsLeftRight,
  router:Path,
  balancer:TreeStructure,
  agent:Cpu,
  scheduler:Clock,
  webhook:WebhooksLogo,
  events:Broadcast,
  stream:Waves,
  search:MagnifyingGlass,
  logs:Scroll,
  metrics:ChartLineUp,
  alerts:Bell,
  backup:CloudArrowUp,
  files:Folder,
  registry:Package,
  container:ShippingContainer,
  cluster:Graph,
  pipeline:FlowArrow,
  git:GitBranch,
  terminal:TerminalWindow,
  app:AppWindow,
  mobile:DeviceMobile,
  map:TreeView,
  ai:Brain,
  docs:BookOpen,
  analytics:ChartBar,
  dashboard:Gauge,
};

export function ServiceIcon({service}) {
  const key=resolveIcon(service);
  const Glyph=glyphs[key];
  if(Glyph) return <Glyph aria-hidden="true" className={'symbol'+(key==='mail'?' violet':key==='gateway'?' blue':'')}/>;
  if(service.app && !service.productAsset && !service.icon) return <GitFork className="symbol"/>;
  const fallback='/icons/categories/'+category(service)+'.png';
  return <img className="symbol" alt="" draggable="false" src={service.productAsset || (service.icon ? '/icons/'+service.icon+'.svg' : fallback)}
    onError={e=>{if(e.currentTarget.getAttribute('src')!==fallback)e.currentTarget.src=fallback}}/>;
}
