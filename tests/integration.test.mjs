import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile,execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createServer as createTLS} from 'node:https';
import {createServer} from 'node:net';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {consumer} from '../scripts/test-consumer.mjs';
import {makeVerifier} from '../server/session.mjs';
import {publication} from '../server/manifestSchema.mjs';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const owner='example/shop';
const commit='a'.repeat(40);
const run=promisify(execFile);
const loopback='127.0.0.1';

test('strict validation rejects ambiguous input',()=>{
  for (const body of ['schemaVersion: 1\nschemaVersion: 2','[]','a: &a [1]\nb: *a',
    '{"schemaVersion":1,"revision":0,"deployments":[]}',
    JSON.stringify({schemaVersion:1,revision:1,deployments:[],commit:'b'.repeat(40)})]) {
    assert.throws(()=>publication(body,commit));
  }
});

test('one consumer, one revision, two services, separate confirmation and restart',async t=>{
  const {cwd,sha,body}=consumer();
  t.after(()=>rmSync(cwd,{force:true,recursive:true}));
  const output=join(cwd,'result');
  const put=(name,text)=>{const path=join(cwd,name);writeFileSync(path,text);return path;};
  const token=()=>randomBytes(32).toString('hex');
  const password=token(),scope=token(),writer=token(),central=token();
  const env={
    INVENTORY_OWNER:owner,INVENTORY_SHA:sha,GITHUB_OUTPUT:output,INVENTORY_VALIDATE:'true'
  };
  const action=(extra={})=>run(process.execPath,[resolve('action/index.mjs')],{cwd,env:{...env,...extra}});
  await action();
  assert.match(readFileSync(output,'utf8'),/revision=1\nservices=2\nresult=validated/);
  const fixture=JSON.parse(body);
  const changed=structuredClone(fixture);
  changed.deployments[0].version='2.0';
  await assert.rejects(action({INVENTORY_YAML:JSON.stringify({...fixture,deployments:[...fixture.deployments,fixture.deployments[0]]})}));
  const portProbe=createServer().listen(0,loopback);
  await once(portProbe,'listening');
  const port=portProbe.address().port;
  await new Promise(resolve=>portProbe.close(resolve));
  const origin='http://'+loopback+':'+port;
  const settings={
    PORTAL_DRAFT_HOST:loopback,PORTAL_DRAFT_PORT:String(port),PORTAL_ORIGIN:origin,
    PORTAL_SUPERADMIN_USERNAME:'operator',PORTAL_DRAFT_FILE:join(cwd,'drafts.json'),
    PORTAL_PASSWORD_HASH_FILE:put('verifier',await makeVerifier(password)),
    PORTAL_MCP_REPOSITORY_TOKENS_FILE:put('owners.json',JSON.stringify({[owner]:put('shop',scope)})),
    PORTAL_MCP_WRITE_TOKEN_FILE:put('write',writer),PORTAL_CI_PUBLISHER_TOKEN_FILE:put('central',central),
    PORTAL_PUBLISHER_ORG:'example',PORTAL_INFRASTRUCTURE_REPOSITORY:'example/platform',
    PORTAL_DEPLOYMENT_REPOSITORIES:JSON.stringify({[owner]:{source:'example/source',run:'example/ops'}})
  };
  let proc;
  async function stop(){
    if(proc?.exitCode===null && !proc.signalCode){proc.kill();await once(proc,'exit');}
  }
  t.after(stop);
  async function start(){
    proc=spawn(process.execPath,['server/drafts.mjs'],{env:settings,stdio:['ignore','ignore','inherit']});
    for(let i=0;i<100;i++){
      if ((await fetch(origin+'/healthz').catch(()=>null))?.ok) return;
      if (proc.exitCode!==null) break;
      await delay(80);
    }
    throw Error('Application did not start');
  }
  async function mcp(credential,name,args={}){
    const client=new Client({name:'test',version:'1.0.0'});
    try {
      await client.connect(new StreamableHTTPClientTransport(new URL(origin+'/mcp'),{
        requestInit:{headers:{authorization:'Bearer '+credential}}
      }));
      const result=await client.callTool({name,arguments:args});
      assert.ok(!result.isError);
      return JSON.parse(result.content[0].text);
    } finally { await client.close(); }
  }
  await start();
  assert.equal((await fetch(origin+'/snapshot.json')).status,401);
  assert.deepEqual((await mcp(writer,'list_inventory')).hosts,[]);
  await stop();
  settings.PORTAL_INVENTORY_FILE=put('base.json',JSON.stringify({
    schemaVersion:1,generatedAt:new Date().toISOString(),hosts:[{id:'north',name:'North'}],
    services:[],repositories:[],routes:[]
  }));
  await start();
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1',
    '-keyout','key','-out','cert'],{cwd,stdio:'ignore'});
  const tls=createTLS({key:readFileSync(join(cwd,'key')),cert:readFileSync(join(cwd,'cert'))},async(req,res)=>{
    const chunks=[];
    for await(const bytes of req)chunks.push(bytes);
    const response=await fetch(origin+req.url,{method:req.method,headers:{
      'content-type':req.headers['content-type'],authorization:req.headers.authorization,
      'x-infra-map-repository':req.headers['x-infra-map-repository'],
      'x-infra-map-commit':req.headers['x-infra-map-commit']
    },body:Buffer.concat(chunks)});
    res.writeHead(response.status).end(await response.text());
  }).listen(0,loopback);
  await once(tls,'listening');
  t.after(()=>tls.close());
  const publish={
    INVENTORY_VALIDATE:'false',INVENTORY_TOKEN:scope,NODE_EXTRA_CA_CERTS:join(cwd,'cert'),
    INVENTORY_ENDPOINT:'https://'+loopback+':'+tls.address().port
  };
  await action(publish);
  await action({...publish,INVENTORY_YAML:body});
  assert.match(readFileSync(output,'utf8'),/result=accepted/);
  for (const [extra,code] of [
    [{INVENTORY_OWNER:'example/other'},403],
    [{INVENTORY_TOKEN:central,INVENTORY_OWNER:'example/platform'},401],
    [{INVENTORY_TOKEN:central,INVENTORY_OWNER:'outside/shop'},401],
    [{INVENTORY_YAML:JSON.stringify(changed)},409],
    [{INVENTORY_YAML:JSON.stringify({...fixture,revision:2,deployments:[{...fixture.deployments[0],host:'unknown'}]})},422]
  ]) await assert.rejects(action({...publish,...extra}),err=>err.stderr.includes('HTTP '+code)&&!err.stderr.includes(scope));
  assert.equal((await mcp(writer,'add_change',{revision:0,change:{type:'new',host:'north',name:'test'}})).revision,1);
  const confirmation={serviceInstanceId:owner+':north:api',version:'1.0',runId:'12',runAttempt:1,confirmedAt:new Date().toISOString()};
  assert.equal((await mcp(scope,'confirm_deployment',confirmation)).status,'recorded');
  await stop();
  await start();
  assert.equal((await mcp(scope,'confirm_deployment',confirmation)).status,'duplicate');
  const live=await mcp(writer,'list_inventory');
  assert.equal(live.services.length,2);
  assert.deepEqual(live.services[0].source,{repository:'example/source',commit:sha});
  assert.equal(live.confirmations[0].runUrl,'https://github.com/example/ops/actions/runs/12/attempts/1');
  assert.equal((await mcp(writer,'list_history')).events.length,1);
  const login=await fetch(origin+'/api/session',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({username:'operator',password})});
  assert.equal(login.status,200);
  const audit=await fetch(origin+'/api/audit',{headers:{cookie:login.headers.get('set-cookie').split(';')[0]}});
  assert.ok((await audit.json()).events.some(e=>e.action==='Confirmación de despliegue'));
});
