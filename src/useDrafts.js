import {portalFetch} from "./api.js";
import {useEffect,useRef,useState} from 'react';

const legacyKey = 'map-draft-v2';
const url = '/api/drafts';

async function readDraft(signal) {
  const response = await portalFetch(url,{signal});
  if (!response.ok) throw new Error('No se pudo leer el borrador');
  return response.json();
}

export function useDrafts(initialDraft) {
  const [changes,setChanges] = useState(initialDraft);
  const [history,setHistory] = useState([]);
  const [status,setStatus] = useState('Cargando borrador…');
  const [images,setImages]=useState({});
  const current = useRef(null);
  const queue = useRef(Promise.resolve());

  function updateState(state) {
    current.current = state;
    setImages(state.hostImages??{});
    setChanges(state.changes ?? initialDraft);
    setHistory(state.history ?? []);
  }

  async function save(change, initialize = false) {
    let base = current.current ?? await readDraft();
    for (let attempt=0; attempt<4; attempt++) {
      if (initialize && base.revision !== 0) {
        updateState(base);
        setStatus('Borrador guardado en el servidor');
        return;
      }
      const updated = change(base.changes ?? initialDraft);
      const response = await portalFetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision:base.revision,changes:updated})});
      if (response.status === 409) {
        base = await response.json();
        if (base.error) throw new Error(base.error);
        continue;
      }
      if (!response.ok) throw new Error((await response.json().catch(()=>({}))).error ?? 'No se pudo guardar el borrador');
      updateState(await response.json());
      setStatus('Borrador guardado en el servidor');
      return;
    }
    throw new Error('El borrador cambió en otro dispositivo. Vuelve a intentarlo.');
  }

  function chooseImage(host,image) {
    const request=queue.current.then(async()=>{
      const response=await portalFetch('/api/host-images',{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({host,image})});
      if(!response.ok) throw new Error();
      setImages(await response.json());
    });
    queue.current=request.catch(()=>{});
    return request;
  }

  function update(change) {
    setStatus('Guardando borrador…');
    queue.current = queue.current.then(() => save(change))
      .catch(error => setStatus(error.message));
  }

  useEffect(() => {
    queue.current = queue.current.then(async () => {
      const state = await readDraft();
      updateState(state);
      let legacy;
      try { legacy = JSON.parse(localStorage.getItem(legacyKey)); } catch {}
      if (state.changes === null && Array.isArray(legacy)) {
        await save(() => legacy, true);
      } else {
        setStatus(state.revision ? 'Borrador guardado en el servidor' : 'Borrador listo');
      }
    }).catch(error => setStatus(error.message));

    const controller = new AbortController();
    let refreshing = false;
    async function refresh() {
      if (refreshing || document.hidden) return;
      refreshing = true;
      const pending = queue.current;
      try {
        await pending;
        if (controller.signal.aborted || pending !== queue.current) return;
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
        const state = await readDraft(signal);
        // A save queued during the request owns the next state transition.
        if (signal.aborted || pending !== queue.current) return;
        if (state.revision===current.current?.revision) setImages(state.hostImages??{});
        if (!current.current || state.revision > current.current.revision) {
          updateState(state);
          setStatus(state.revision ? 'Borrador guardado en el servidor' : 'Borrador listo');
        }
      } catch {
        // Keep the last known revision and retry on focus or the next tick.
      } finally {
        refreshing = false;
      }
    }
    const timer = setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return [changes,update,status,history,{images,chooseImage}];
}
