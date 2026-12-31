import {serviceIcons} from './serviceIcons.mjs';
import {parseManifest} from './manifestFiles.mjs';
import {z} from 'zod';

const slug = z.string().regex(/^[a-z0-9][a-z0-9.-]{0,62}$/);
const deployment = z.object({
  service:slug, host:slug, icon:z.enum(Object.keys(serviceIcons)).optional(),
  version:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.+-]{0,127}$/),
  requirements:z.array(slug).max(32),
  connections:z.array(z.object({
    target:z.string().regex(/^[\w.-]+\/[\w.-]+:[\w.-]+:[\w.-]+$/).max(256),
    protocol:slug
  }).strict()).max(64)
}).strict();
export const schema = z.object({
  schemaVersion:z.literal(1), revision:z.number().int().positive().safe(),
  commit:z.string().regex(/^[a-f0-9]{40}$/),
  deployments:z.array(deployment).max(128)
}).strict();

export function publication(body,commit) {
  const raw = parseManifest(body);
  if (commit !== undefined) {
    if (Object.hasOwn(raw,'commit') && raw.commit !== commit) throw new Error('Commit mismatch');
    raw.commit = commit;
  }
  const doc = schema.parse(raw);
  const keys = new Set(doc.deployments.map(item=>item.host+':'+item.service));
  if (keys.size !== doc.deployments.length) throw new Error('Duplicate service');
  return doc;
}
