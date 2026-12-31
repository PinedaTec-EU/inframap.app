import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {publication} from '../server/manifestSchema.mjs';

const limit = 131072;
function readCommit(sha) {
  function git(...args) {
    return execFileSync('git', ['--no-replace-objects', ...args], {
      maxBuffer:limit, stdio:['ignore','pipe','ignore']
    });
  }
  if (git('cat-file','-t',sha).toString().trim() !== 'commit') throw Error();
  const entry = git('ls-tree',sha,'--','infra-map.yaml').toString();
  const blob = /^100644 blob ([0-9a-f]{40})\tinfra-map\.yaml\n$/.exec(entry);
  if (!blob || Number(git('cat-file','-s',blob[1])) > limit) throw Error();
  return new TextDecoder('utf-8',{fatal:true}).decode(git('cat-file','blob',blob[1]));
}

async function send(body, owner, sha) {
  const {INVENTORY_ENDPOINT:endpoint, INVENTORY_TOKEN:token} = process.env;
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.origin !== endpoint || !/^[a-f0-9]{64}$/.test(token ?? '')) throw Error();
  const headers = {
    'authorization':'Bearer '+token, 'content-type':'application/yaml',
    'x-infra-map-repository':owner, 'x-infra-map-commit':sha
  };
  for (let attempt=0; attempt<3; attempt++) {
    const response = await fetch(url.origin+'/api/v1/manifest', {
      method:'PUT', headers, body, redirect:'error', signal:AbortSignal.timeout(15000)
    }).catch(()=>null);
    if (response?.status===200) {
      const receipt=await response.json();
      if (receipt.status!==200) throw Error();
      return;
    }
    await response?.body?.cancel();
    if (response && ![408,429,500,502,503,504].includes(response.status)) {
      console.error('Publication refused (HTTP '+response.status+').');
      throw Error();
    }
    if (attempt<2) await delay(500*2**attempt);
  }
  throw Error();
}

async function run() {
  const {INVENTORY_OWNER:owner, INVENTORY_SHA:sha, INVENTORY_YAML:generated,
    INVENTORY_VALIDATE:validate, GITHUB_OUTPUT:output} = process.env;
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(owner ?? '') ||
      !/^[a-f0-9]{40}$/.test(sha ?? '') || !['true','false'].includes(validate)) throw Error();
  const body = generated || readCommit(sha);
  if (Buffer.byteLength(body)>limit) throw Error();
  const doc = publication(body,sha);
  const local = new Set(doc.deployments.map(item=>[owner,item.host,item.service].join(':')));
  for (const {connections} of doc.deployments) {
    for (const {target} of connections) {
      if (target.startsWith(owner+':') && !local.has(target)) throw Error();
    }
  }
  if (validate==='false') await send(body,owner,sha);
  const result = validate==='true' ? 'validated' : 'accepted';
  appendFileSync(output,'revision='+doc.revision+'\nservices='+local.size+'\nresult='+result+'\n');
  console.log('Inventory '+result+' ('+local.size+' services).');
}

run().catch(()=>{
  console.error('Check the commit, inventory schema, endpoint and authorization.');
  process.exitCode = 1;
});
