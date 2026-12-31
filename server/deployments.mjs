import {provenance} from './ownership.mjs';
import {z} from 'zod';

export const confirmationInput = {
  serviceInstanceId: z.string().min(1).max(512),
  version: z.string().trim().min(1).max(128),
  runId: z.string().regex(/^[1-9][0-9]{0,19}$/),
  runAttempt: z.number().int().positive().max(10000),
  confirmedAt: z.string().datetime({precision:3}),
};

export function openDeployments(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS deployment_confirmations (
      instance_id TEXT NOT NULL, run_id TEXT NOT NULL, attempt INTEGER NOT NULL,
      confirmed_at TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY (instance_id, run_id, attempt)
    );
    CREATE INDEX IF NOT EXISTS deployment_confirmations_latest
      ON deployment_confirmations (instance_id, confirmed_at DESC);
  `);
  const insert = db.prepare('INSERT OR IGNORE INTO deployment_confirmations VALUES (?,?,?,?,?)');
  const read = db.prepare('SELECT payload FROM deployment_confirmations WHERE instance_id=? AND run_id=? AND attempt=?');
  const latest = db.prepare(`
    SELECT payload FROM (
      SELECT payload, instance_id, ROW_NUMBER() OVER (PARTITION BY instance_id ORDER BY
        confirmed_at DESC, length(run_id) DESC, run_id DESC, attempt DESC) AS position
      FROM deployment_confirmations
    ) WHERE position=1 ORDER BY instance_id
  `);
  return {
    list: () => latest.all().map(row => JSON.parse(row.payload)),
    record(event) {
      const key = [event.serviceInstanceId,event.runId,event.runAttempt];
      const payload = JSON.stringify(event);
      if (insert.run(...key,event.confirmedAt,payload).changes) return 'recorded';
      return read.get(...key).payload === payload ? 'duplicate' : 'conflict';
    },
  };
}

export function deploymentOperations(store, inventory, clock = Date.now) {
  const findService = id => inventory.services.find(service => service.id===id);
  const hosts = new Map(inventory.hosts.map(host => [host.id,host.name]));
  return {
    list: () => store.list().flatMap(event => {
      const service = findService(event.serviceInstanceId);
      return service && hosts.has(service.host)
        ? [{...event, service:service.name, host:hosts.get(service.host)}] : [];
    }),
    confirm(repository, input) {
      const service = findService(input.serviceInstanceId);
      if (!input.serviceInstanceId.startsWith(repository+':') || !service || !hosts.has(service.host)) {
        return {error:'Instance is outside the authorized repository inventory'};
      }
      const confirmedAt = Date.parse(input.confirmedAt);
      if (!Number.isFinite(confirmedAt) || confirmedAt > clock() + 300_000) {
        return {error:'Invalid deployment completion time'};
      }
      const event = {
        ...input, confirmedAt:new Date(confirmedAt).toISOString(),
        runUrl:`https://github.com/${provenance(repository).run}/actions/runs/${input.runId}/attempts/${input.runAttempt}`,
      };
      const status = store.record(event);
      if (status === 'conflict') return {error:'This execution already has a different confirmation'};
      console.info(JSON.stringify({operation:'confirm_deployment',repository,instance:service.id,runId:input.runId,status}));
      return {status};
    },
  };
}
