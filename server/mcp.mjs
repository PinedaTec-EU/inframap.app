import {acceptsPublisher} from './ownership.mjs';
import {serviceIcons} from './serviceIcons.mjs';
import {randomUUID} from 'node:crypto';
import {confirmationInput} from './deployments.mjs';
import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {join} from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const text = z.string().trim().min(1).max(512);
const changeInput = z.object({
  type:z.enum(['host','new','edit','move','remove']),
  host:text,
  name:text.optional(),
  service:text.optional(),
  version:text.optional(),
  icon:text.optional(),
  serviceIcon:z.enum(['auto',...Object.keys(serviceIcons)]).optional(),
  reason:text.optional(),
  impactReviewed:text.optional(),
}).strict();

function readToken(path) {
  if (!path) return null;
  const token = readFileSync(path,'utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Invalid MCP token configuration');
  return Buffer.from('Bearer '+token);
}

function repositoryTokens(path, reserved) {
  if (!path) return [];
  const config = JSON.parse(readFileSync(path,'utf8'));
  if (!config || Array.isArray(config) || typeof config !== 'object') {
    throw new Error('Invalid MCP repository credential configuration');
  }
  const owners = new Set();
  return Object.entries(config).map(([repository,file]) => {
    const key = repository.toLowerCase();
    if (owners.has(key)) throw new Error('Duplicate MCP repository');
    owners.add(key);
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) || typeof file !== 'string' || !file) {
      throw new Error('Invalid MCP repository credential entry');
    }
    const token = readToken(file);
    if (reserved.some(other => matches(token,other))) throw new Error('Duplicate MCP credential');
    reserved.push(token);
    return {repository,token};
  });
}

function matches(header,token) {
  return token && header.length === token.length && timingSafeEqual(header,token);
}

function result(value) {
  return {content:[{type:'text',text:JSON.stringify(value)}],isError:Boolean(value.error)};
}

// Client labels are optional audit hints. Never use them for authorization.
export function auditContext(headers,repository,canWrite) {
  const agent=headers['x-infra-map-agent'];
  const repo=headers['x-infra-map-repository'];
  const validAgent=typeof agent==='string' && /^[a-zA-Z][a-zA-Z0-9._-]{0,39}$/.test(agent);
  const declared=typeof repo==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,38}\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(repo);
  return {
    requestId:randomUUID(),
    permission:repository?'Confirmación':canWrite?'Escritura':'Lectura',
    ...(validAgent?{agent,agentSource:'declared'}:{}),
    ...(repository?{repository,repositorySource:'credential'}:
      declared?{repository:repo,repositorySource:'declared'}:{}),
  };
}

function createServer(operations, canWrite, confirm, inventory, deployments, audit, context) {
  function read(action,value){
    audit?.({...context,kind:'Agente',actor:canWrite?'MCP · escritura':'MCP · lectura',channel:'MCP',action,resource:'Infra Map'});
    return result(value);
  }
  const server = new McpServer({name:'inframap',version:'1.0.0'});
  if (confirm) {
    server.registerTool('confirm_deployment',{
      description:'Confirm a successful deployment of an inventory instance owned by this repository.',
      inputSchema:confirmationInput,
    }, async input => result(confirm(input)));
    return server;
  }
  server.registerTool('list_changes',{description:'Read the current projected changes and their revision.'},
    async () => read('list_changes',operations.list()));
  server.registerTool('list_history',{
    description:'Read audit events after a revision. Continue with the next revision if more events are available.',
    inputSchema:{afterRevision:z.number().int().nonnegative().default(0)},
  }, async ({afterRevision}) => read('list_history',operations.history(afterRevision)));
  server.registerTool('list_inventory',{description:'Read inventory and confirmed deployments.'},
    async () => read('list_inventory',{...inventory,confirmations:deployments.list()}));
  if (canWrite) {
    server.registerTool('add_change',{
      description:'Add one projected change at the expected revision. Returns impact details if a retirement needs review.',
      inputSchema:{revision:z.number().int().nonnegative(),change:changeInput},
    },async ({revision,change}) => result(await operations.write(revision,change,undefined,context)));
    server.registerTool('edit_change',{
      description:'Replace one existing editable proposal at the expected revision.',
      inputSchema:{revision:z.number().int().nonnegative(),id:text,change:changeInput},
    },async ({revision,id,change}) => result(await operations.write(revision,change,id,context)));
  }
  return server;
}

export function createMcpHandler(operations, deployments, inventory, audit) {
  function credentialFile(setting, filename) {
    if (process.env[setting]) return process.env[setting];
    const directory = process.env.PORTAL_MCP_CREDENTIAL_DIRECTORY;
    if (!directory) return null;
    const candidate = join(directory,filename);
    return existsSync(candidate) ? candidate : null;
  }

  const reader = readToken(credentialFile('PORTAL_MCP_READ_TOKEN_FILE','read-token'));
  const writer = readToken(credentialFile('PORTAL_MCP_WRITE_TOKEN_FILE','write-token'));
  if (reader && matches(reader,writer)) throw new Error('Duplicate MCP credential');
  // This credential authorizes central manifest and category publication, never MCP.
  const publisher = readToken(credentialFile('PORTAL_CI_PUBLISHER_TOKEN_FILE','publisher-token'));
  if (publisher && (matches(publisher,reader) || matches(publisher,writer))) {
    throw new Error('Duplicate publisher credential');
  }
  const repositories = repositoryTokens(
    credentialFile('PORTAL_MCP_REPOSITORY_TOKENS_FILE','repositories.json'),[reader,writer,publisher]);

  const handler = async (request,response) => {
    if (!reader && !writer && !repositories.length) return response.writeHead(404).end();
    if (request.headers.origin) return response.writeHead(403).end();
    const authorization = Buffer.from(request.headers.authorization ?? '');
    const canWrite = matches(authorization,writer);
    const identity = repositories.find(({token}) => matches(authorization,token));
    if (!identity && !canWrite && !matches(authorization,reader)) {
      return response.writeHead(401,{'WWW-Authenticate':'Bearer'}).end();
    }
    const context=auditContext(request.headers,identity?.repository,canWrite);
    const server = createServer(operations,canWrite,identity && (input => deployments.confirm(identity.repository,input,context)),inventory,deployments,audit,context);
    const transport = new StreamableHTTPServerTransport({enableJsonResponse:true});
    response.once('close',() => void server.close());
    await server.connect(transport);
    await transport.handleRequest(request,response);
  };
  handler.isPublisher = request => Boolean(matches(Buffer.from(request.headers.authorization ?? ''),publisher));
  handler.repository = request => {
    const header = Buffer.from(request.headers.authorization ?? '');
    if (matches(header,publisher)) {
      const owner = request.headers['x-infra-map-repository'];
      if (acceptsPublisher(owner)) return owner;
      return;
    }
    return repositories.find(({token}) => matches(header,token))?.repository;
  };
  return handler;
}
