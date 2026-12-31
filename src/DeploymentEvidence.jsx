import {portalFetch} from "./api.js";
import {useEffect, useState} from 'react';

export function DeploymentEvidence() {
  const [deployments,setDeployments] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(10_000)]);
        const response = await portalFetch('/api/deployments',{cache:'no-store',signal});
        if (response.ok) {
          const data = await response.json();
          if (!controller.signal.aborted && Array.isArray(data)) setDeployments(data);
        }
      } catch {
        // Keep the latest evidence visible during an interrupted refresh.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh,15_000);
      }
    }
    void refresh();
    return () => { clearTimeout(timer); controller.abort(); };
  }, []);
  if (!deployments.length) return null;
  return <section aria-labelledby="confirmed-deployments">
    <h2 id="confirmed-deployments">Despliegues confirmados</h2>
    <ul>{deployments.map(deployment => <li key={deployment.serviceInstanceId}>
      <strong>{deployment.service}</strong>{' · '}
      <code>{deployment.version}</code>{' · '}
      {deployment.host}{' · '}
      <a href={deployment.runUrl}>Ver ejecución de GitHub Actions</a>
    </li>)}</ul>
  </section>;
}
