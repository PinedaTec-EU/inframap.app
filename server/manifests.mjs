import {openManifestFiles} from './manifestFiles.mjs';
import {schema,publication} from './manifestSchema.mjs';
import {infrastructure,provenance} from './ownership.mjs';
import {z} from 'zod';

// Check only the mounted seed, before restoring any repository-owned documents.
export function assertInfrastructureBootstrap(snapshot) {
  const {source,hosts,services,repositories,routes} = snapshot;
  const shared = item => item.source?.repository === infrastructure && item.source.commit === source.commit;
  const empty = list => Array.isArray(list) && list.length === 0;
  const invalid = () => { throw new Error('Expected an infrastructure-only bootstrap from '+infrastructure); };
  if (!infrastructure || snapshot.schemaVersion !== 1 || source?.repository !== infrastructure ||
      !/^[0-9a-f]{40}$/.test(source.commit) || 'retirement' in snapshot ||
      !empty(repositories) || !empty(routes) || !Array.isArray(hosts) || !hosts.length ||
      !Array.isArray(services) || !services.length) invalid();

  const hostIds = new Set(hosts.map(host => host.id));
  for (const host of hosts) {
    if (!shared(host) || !(host.observability ?? []).every(shared)) invalid();
  }
  for (const service of services) {
    const prefix = infrastructure+':'+service.host+':module.';
    if (!shared(service) || !hostIds.has(service.host) || !service.id.startsWith(prefix) ||
        !/^[a-zA-Z0-9_-]+$/.test(service.id.slice(prefix.length)) || service.id.endsWith('_proxy')) invalid();
  }
}

const storedSchema = schema.extend({sourceRepository:z.string().optional(),updatedAt:z.string().datetime()});

async function restore(storage,files,project) {
  // One-time migration. Preserve the SQLite record as a backup, never merge it
  // again after success. A restart during migration resumes only missing files.
  const migrate = !storage.get('manifest-files-v1');
  const previous = migrate ? storage.get('manifests-v1') ?? {} : {};
  const existing = await files.load();
  const documents = {...previous,...existing};
  const owners = new Set();
  for (const [owner,doc] of Object.entries(documents)) {
    const key = owner.toLowerCase();
    if (owners.has(key) || key === infrastructure.toLowerCase()) throw new Error('Invalid inventory owner');
    owners.add(key);
    documents[owner] = storedSchema.parse(doc);
  }
  const current = project(documents);
  if (!current) throw new Error('Stored manifests conflict with base inventory');
  if (migrate) {
    for (const owner of Object.keys(previous)) {
      if (!Object.hasOwn(existing,owner)) await files.replace(owner,documents[owner]);
    }
    storage.set('manifest-files-v1',true);
  }
  return {documents,current};
}

export async function manifestStore(storage,inventory,directory,applyCategories=()=>{}) {
  const files = await openManifestFiles(directory);
  const base = structuredClone(inventory);
  function project(data) {
    const next = structuredClone(base);
    for (const repository of Object.keys(data).sort()) {
      const doc = data[repository];
      const cards = [], edges = [];
      for (const item of doc.deployments) {
        const id = [repository,item.host,item.service].join(':');
        cards.push(id);
        next.services.push({id,host:item.host,name:item.service,version:item.version,
          ...(item.icon && {serviceIcon:item.icon}),requirements:item.requirements,state:'Declarado',source:{repository:doc.sourceRepository ?? repository,commit:doc.commit}});
        for (const connection of item.connections) {
          edges.push({from:id,to:connection.target,protocol:connection.protocol});
        }
      }
      next.repositories.push({name:repository,cards,edges,manifest:doc.commit,revision:doc.revision});
    }
    const ids = new Set(next.services.map(s=>s.id));
    if (ids.size !== next.services.length ||
        next.services.some(s=>!next.hosts.some(h=>h.id===s.host)) ||
        next.routes.some(route=>!ids.has(route.from) || !ids.has(route.to) ||
          (route.via!=null && !ids.has(route.via))) ||
        next.repositories.some(repo=>repo.cards.some(id=>!ids.has(id)) ||
          repo.edges.some(edge=>!ids.has(edge.from) || !ids.has(edge.to)))) return null;
    const latest = Object.values(data).map(d=>d.updatedAt).sort().at(-1);
    if (latest && Date.parse(latest) > Date.parse(next.generatedAt)) next.generatedAt = latest;
    return next;
  }
  const {documents,current} = await restore(storage,files,project);
  Object.assign(inventory,current);

  async function accept(repository,body,commit) {
    const owner = repository.toLowerCase();
    if (owner === infrastructure.toLowerCase() ||
        Object.keys(documents).some(key=>key.toLowerCase()===owner && key!==repository)) return 403;
    let doc;
    try { doc = publication(body,commit); } catch { return 400; }
    const previous = documents[repository];
    if (previous && doc.revision <= previous.revision) {
      // A new release may reuse the same inventory revision. Keep the SHA that
      // actually introduced it. Older revisions and conflicting content fail.
      const unchanged = doc.revision === previous.revision &&
        JSON.stringify(doc.deployments) === JSON.stringify(previous.deployments);
      return unchanged && (commit !== undefined || doc.commit === previous.commit) ? 200 : 409;
    }
    const {source} = provenance(repository);
    if (source !== repository) doc.sourceRepository = source;
    doc.updatedAt = new Date(Math.max(Date.now(),Date.parse(inventory.generatedAt)+1)).toISOString();
    const next = project({...documents,[repository]:doc});
    if (!next) return 422;
    await files.replace(repository,doc);
    documents[repository] = doc;
    applyCategories(next);
    Object.assign(inventory,next);
    return 200;
  }

  // The single workload writer serializes validation and commit across owners
  // because one repository can reference a service declared by another.
  let pending = Promise.resolve();
  return (repository,body,commit) => {
    const result = pending.then(()=>accept(repository,body,commit));
    pending = result.catch(()=>{});
    return result;
  };
}

export async function publishManifest(request,respond,repository,save) {
  if (!repository) return respond(401);
  if (request.method!=='PUT') return respond(405);
  if (request.headers['content-type']?.split(';')[0]!=='application/yaml') return respond(415);
  const source = request.headers['x-infra-map-repository'];
  const commit = request.headers['x-infra-map-commit'];
  if (commit !== undefined || source !== undefined) {
    if (source !== repository) return respond(403);
    if (!/^[a-f0-9]{40}$/.test(commit ?? '')) return respond(400);
  }
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of request) {
      size += chunk.length;
      if (size>131072) return respond(413);
      chunks.push(chunk);
    }
    let text;
    try { text = new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)); }
    catch { return respond(400); }
    return respond(await save(repository,text,commit));
  } catch { return respond(500); }
}
