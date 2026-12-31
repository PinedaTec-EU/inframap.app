import React,{useRef} from 'react';
import {Info,X} from '@phosphor-icons/react';
import {version} from '../package.json';
import mark from './brand/infra-map-512.png';
import smallMark from './brand/infra-map-64.png';

function Identity(){
  return <div className="identity">
    <img src={mark} alt="" width="144" height="144"/>
    <strong>Infra Map</strong>
    <span>Version {__PORTAL_VERSION__ || version}{!__PORTAL_VERSION__ && ' · Preview'}</span>
  </div>;
}

export function Signature(){
  return <a href="https://github.com/PinedaTec-EU/inframap.app" target="_blank" rel="noopener noreferrer">inframap.app</a>;
}

export function PortalBrand(){
  const about=useRef(null);
  return <>
    <button className="brand" title="About Infra Map" aria-label="About Infra Map"
      aria-haspopup="dialog" onClick={()=>about.current.showModal()}>
      <img src={smallMark} width="34" height="34" alt=""/> Infra Map <Info/>
    </button>
    <dialog ref={about} className="dialog about" aria-label="About Infra Map">
      <div>
        <button className="icon" aria-label="Close" onClick={()=>about.current.close()}><X/></button>
        <Identity/>
        <button onClick={()=>{about.current.close();window.dispatchEvent(new Event('infra-map-notes'));}}>Release notes</button>
        <Signature/>
      </div>
    </dialog>
  </>;
}

export {Identity};
