import {PaperPlaneTilt,FloppyDisk} from '@phosphor-icons/react';
import React,{useEffect,useState} from 'react';
import {Switch} from './Switch.jsx';
import {portalFetch} from './api.js';

export function SlackPreferences(){
  const [form,setForm]=useState(null);
  const [token,setToken]=useState('');
  const [reset,setReset]=useState(false);
  const [proof,setProof]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    portalFetch('/api/slack').then(response=>{
      if(!response.ok)throw Error();
      return response.json();
    }).then(setForm).catch(()=>setMessage('Could not load Slack settings.'));
  },[]);
  async function submit(test){
    if(busy||(!test&&!proof))return;
    setProof(null);
    setBusy(true);
    setMessage('');
    try{
      const response=await portalFetch('/api/slack'+(test?'/test':''),{
        method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({proof:test?undefined:proof,enabled:form.enabled,families:form.families,channel:form.channel.trim(),token:reset?null:token.trim()||undefined})
      });
      if(response.status===409){
        setMessage('Send a new test before saving.');
        return;
      }
      if(!response.ok)throw Error();
      const result=await response.json();
      if(test){
        if(result.ok)setProof(result.proof);
        setMessage(result.ok?'Test message sent.':'Delivery failed. Check the channel and bot permissions.');
      }else{
        setForm(result);
        setToken('');
        setReset(false);
        setMessage(result.ready?'Settings saved.':'Saved. Configure the channel or bot to enable delivery.');
      }
    }catch{setMessage('Check your channel ID and bot token.');}
    finally{setBusy(false);}
  }
  return <section lang="en" className="settings-panel slack-settings">
    <header>
      <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
        {['#36c5f0','#2eb67d','#ecb22e','#e01e5a'].map((fill,i)=>
          <g key={fill} fill={fill} transform={`rotate(${90*i} 16 16)`}>
            <rect x="1" y="9" width="14" height="6" rx="3"/><path d="M15 7h-3a3 3 0 1 1 3-3Z"/>
          </g>)}
      </svg>
      <div><h2>Slack</h2>
    <p>Choose which releases, inventory changes, proposals and deployments to announce across the workspace.</p></div>
    </header>
    {form&&<fieldset disabled={busy} onChange={()=>{setProof(null);setMessage('');}}>
      <Switch className="preference-check" checked={form.enabled} onChange={e=>setForm({...form,enabled:e.target.checked})}>Enable notifications</Switch>
      <details>
        <summary>Notification types</summary>
        {Object.entries({releases:'Infra Map releases and updates',inventory:'Resources, connections and routes',deployments:'Confirmed deployments',proposals:'Draft proposals'}).map(([id,label])=>
          <Switch key={id} className="preference-check" checked={form.families[id]}
            onChange={e=>setForm({...form,families:{...form.families,[id]:e.target.checked}})}>{label}</Switch>)}
      </details>
      <label>Channel ID<input type="text" value={form.channel} placeholder={form.defaultChannel||'No channel in server configuration'}
        onChange={e=>setForm({...form,channel:e.target.value})}/></label>
      <small>Leave blank to use the channel from server configuration.</small>
      <label>Bot token<input type="password" autoComplete="new-password" value={token} disabled={!form.canReplace||reset}
        placeholder={reset?'Use server configuration':!form.hasToken?'No token available':form.customToken?'Keep custom token':'Keep server configuration token'}
        onChange={e=>setToken(e.target.value)}/></label>
      {!form.canReplace&&<small>Configure the encryption key in server configuration to save another token.</small>}
      {form.customToken&&<Switch className="preference-check" checked={reset} onChange={e=>{setReset(e.target.checked);setToken('');}}>Use the server configuration token again</Switch>}
      <small>Send a test with these settings before saving. Tests are sent even when notifications are off.</small>
      <div className="slack-actions">
        <button type="button" onClick={()=>submit(true)}><PaperPlaneTilt/> Send test</button>
        <button type="button" className="primary" disabled={!proof||busy} onClick={()=>submit(false)}><FloppyDisk/> Save Slack settings</button>
      </div>
    </fieldset>}
    <span role="status">{message}</span>
  </section>;
}
