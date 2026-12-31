import {z} from 'zod';

const repo = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/);
export const infrastructure = process.env.PORTAL_INFRASTRUCTURE_REPOSITORY
  ? repo.parse(process.env.PORTAL_INFRASTRUCTURE_REPOSITORY) : '';

const bindings = z.record(repo, z.object({source:repo, run:repo}).strict())
  .parse(JSON.parse(process.env.PORTAL_DEPLOYMENT_REPOSITORIES ?? '{}'));

export function provenance(owner) {
  return Object.hasOwn(bindings,owner) ? bindings[owner] : {source:owner, run:owner};
}

export function acceptsPublisher(owner) {
  return repo.safeParse(owner).success &&
    owner.split('/')[0] === process.env.PORTAL_PUBLISHER_ORG &&
    owner.toLowerCase() !== infrastructure.toLowerCase();
}
