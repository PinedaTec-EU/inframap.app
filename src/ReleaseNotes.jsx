import React,{useEffect,useRef,useState} from 'react';
import {ArrowUpRight,X} from '@phosphor-icons/react';
import {portalFetch} from './api.js';
import {Switch} from './Switch.jsx';
import {presentation} from './releaseHistory.js';
import mark from './brand/infra-map-64.png';
import {version as previewVersion} from '../package.json';

const key='inframap:release-notes:superadmin';
function read(){
  try{return JSON.parse(localStorage.getItem(key));}catch{return null;}
}

export function ReleaseNotes({freshLogin}){
  const dialog=useRef(null);
  const content=useRef(null);
  const [history,setHistory]=useState(null);
  const [group,select]=useState('latest');
  const [warning,warn]=useState('');
  function save(preference){
    try{
      if(presentation({version:preference.version,changes:[]},read()).rollback)return false;
      localStorage.setItem(key,JSON.stringify(preference));
      return true;
    }catch{return false;}
  }
  useEffect(()=>{
    const controller=new AbortController();
    const modal=dialog.current;
    let requested=location.hash==='#release-notes';
    function open(){
      requested=true;
      select('latest');
      if(!modal.open)modal.showModal();
    }
    function linked(){if(location.hash==='#release-notes')open();}
    window.addEventListener('infra-map-notes',open);
    window.addEventListener('hashchange',linked);
    portalFetch('/api/release-notes',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])})
      .then(response=>response.ok?response.json():null)
      .then(data=>{
        if(controller.signal.aborted)return;
        const version=__PORTAL_VERSION__||previewVersion;
        if(!data||data.version&&data.version!==version)throw Error();
        const view=presentation({...data,version},read(),freshLogin);
        setHistory(view);
        if((freshLogin||requested)&&!view.rollback&&!save(view.preference))warn('This preference only applies to this session.');
        if(requested||(view.automatic&&!document.querySelector('dialog[open]')))open();
      }).catch(()=>{
        if(controller.signal.aborted)return;
        setHistory(false);
        if(requested)open();
      });
    return ()=>{
      controller.abort();
      window.removeEventListener('infra-map-notes',open);
      window.removeEventListener('hashchange',linked);
      modal.close();
    };
  },[freshLogin]);
  const rows=history?.groups?.get(group)??[];
  const pref=history?.preference;
  function mute(event){
    const preference={...pref,muted:event.target.checked};
    setHistory({...history,preference});
    warn(save(preference)?'':'This preference only applies to this session.');
  }
  return <dialog lang="en" className="dialog release-dialog" ref={dialog} aria-labelledby="release-title"
    onClose={()=>{
      if(location.hash==='#release-notes')window.history.replaceState(null,'',location.pathname+location.search);
      document.querySelector('.brand')?.focus();
    }}>
    <header>
      <img src={mark} width="38" height="38" alt=""/>
      <div><h2 id="release-title">What’s new in Infra Map</h2>
        <p>Installed version · {__PORTAL_VERSION__||previewVersion}</p></div>
      <button className="icon" aria-label="Close release notes" autoFocus onClick={()=>dialog.current.close()}><X/></button>
    </header>
    {history?<section className="release-body">
      <aside aria-label="Versions">
        {[...history.groups].map(([id,entries])=><button key={id} aria-current={group===id?'true':undefined}
          onClick={()=>{select(id);content.current.scrollTop=0;}}>
          {id==='latest'?'Latest':id+'.x'} <span>{entries.length}</span></button>)}
      </aside>
      <section ref={content} aria-label="Published changes" tabIndex={0}>
        <h3>{group==='latest'?(pref.baseline?'Since version '+pref.baseline:'In this version'):'History · '+group+'.x'}</h3>
        {!rows.length&&<p>No changes are recorded for this version.</p>}
        <ol>{rows.map(item=><li key={item.number}>
          <div><strong>{item.version}</strong>
            <a href={'https://github.com/PinedaTec-EU/inframap.app/pull/'+item.number} target="_blank" rel="noopener noreferrer">
              #{item.number} <ArrowUpRight size={14}/></a></div>
          <h4>{item.title}</h4>
          {item.summary&&<p>{item.summary}</p>}
        </li>)}</ol>
      </section>
    </section>:<p role="status">{history===null?'Loading release notes…':'Release notes are unavailable.'}</p>}
    <footer>
      <section>{pref&&!history.rollback&&<Switch className="preference-check" checked={pref.muted} onChange={mute}>Don’t show this version again</Switch>}
        {warning&&<small role="status">{warning}</small>}</section>
      <button className="primary" onClick={()=>dialog.current.close()}>Close</button>
    </footer>
  </dialog>;
}
