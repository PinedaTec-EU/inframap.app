import {ReleaseNotes} from './ReleaseNotes.jsx';
import {Identity,Signature} from "./Brand.jsx";
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowRight,LockKey} from '@phosphor-icons/react';
import '@fontsource-variable/inter/index.css';
import '@xyflow/react/dist/style.css';
import {App,savedTheme} from './App.jsx';
import './styles.css';

function Portal(){
  const [snapshot,setSnapshot]=useState();
  const [freshLogin,setFreshLogin]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);

  async function load(afterLogin=false){
    try {
      const response=await fetch('/snapshot.json',{cache:'no-store'});
      if(response.status===401) return setSnapshot(null);
      if(!response.ok) throw new Error();
      const next=await response.json();
      setFreshLogin(afterLogin);
      setSnapshot(next);
      setError('');
    } catch {setError('No se pudo cargar el inventario.'); setSnapshot(null);}
  }

  useEffect(()=>{
    function expire(){setSnapshot(null);setError('La sesión ha terminado. Vuelve a entrar.');}
    function restore(event){if(event.persisted) location.reload();}
    window.addEventListener('session-expired',expire);
    window.addEventListener('pageshow',restore);
    load();
    return ()=>{
      window.removeEventListener('session-expired',expire);
      window.removeEventListener('pageshow',restore);
    };
  },[]);

  useEffect(()=>{
    if(!snapshot)return;
    const controller=new AbortController();
    async function check(){
      try {
        const res=await fetch('/snapshot.json',{cache:'no-store',signal:controller.signal});
        if(res.ok){
          const next=await res.json();
          if(!controller.signal.aborted && (next.hardwareRevision!==snapshot.hardwareRevision||next.categoryRevision!==snapshot.categoryRevision||next.generatedAt!==snapshot.generatedAt)) setSnapshot(next);
        }
        if(res.status===401) window.dispatchEvent(new Event('session-expired'));
      } catch { /* Retry on focus or next interval. */ }
    }
    const timer=setInterval(check,30000);
    window.addEventListener('focus',check);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',check);controller.abort();};
  },[snapshot]);

  async function login(event){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const response=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(Object.fromEntries(data))});
      if(response.ok) await load(true);
      else setError(response.status===429?'Demasiados intentos. Espera un minuto.':'No se pudo iniciar sesión. Revisa las credenciales.');
    } catch {setError('No se pudo conectar con el portal.');}
    finally {setBusy(false);}
  }
  async function logout(){
    try {
      const response=await fetch('/api/session',{method:'DELETE'});
      if(!response.ok) throw new Error();
      setSnapshot(null);
      setError('');
    } catch {window.alert('No se pudo cerrar la sesión. Inténtalo de nuevo.');}
  }

  if(snapshot===undefined) return <p role="status">Cargando…</p>;
  if(snapshot) return <><App snapshot={snapshot} logout={logout}/><ReleaseNotes freshLogin={freshLogin}/></>;
  return <main className="login">
    <form onSubmit={login}>
      <Identity/>
      <h1>Acceso privado</h1>
      <label>Usuario<input required autoFocus autoComplete="username" name="username" maxLength={128}/></label>
      <label>Contraseña<input required type="password" autoComplete="current-password" name="password" maxLength={256}/></label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}><LockKey/> {busy?'Verificando…':'Iniciar sesión'} <ArrowRight/></button>
      <Signature/>
    </form>
  </main>;
}
document.documentElement.dataset.theme=savedTheme();
createRoot(document.getElementById('root')).render(<Portal/>);
