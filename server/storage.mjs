import {openDeployments} from './deployments.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {defaultPreferences} from './mapPreferences.mjs';

export function openStorage(databasePath, legacyPath) {
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec('CREATE TABLE IF NOT EXISTS portal_state (name TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  const read = db.prepare('SELECT payload FROM portal_state WHERE name = ?');
  const write = db.prepare('INSERT INTO portal_state (name,payload) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload');
  const insert = db.prepare('INSERT OR IGNORE INTO portal_state (name,payload) VALUES (?,?)');
  if (!read.get('drafts')) {
    let drafts = {revision:0,changes:legacyPath ? null : [],history:[]};
    if (legacyPath) {
      try { drafts = JSON.parse(readFileSync(legacyPath,'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    insert.run('drafts',JSON.stringify(drafts));
  }
  insert.run('preferences',JSON.stringify(defaultPreferences));
  db.exec('CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
  const record = db.prepare('INSERT INTO audit(payload) VALUES (?)');
  const recent = db.prepare('SELECT id,payload FROM audit WHERE id < ? ORDER BY id DESC LIMIT 101');
  db.exec("CREATE INDEX IF NOT EXISTS audit_receipts ON audit(id DESC) WHERE json_extract(payload,'$.action') IN ('Actualizó categoría','Inicio')");
  const receipts=db.prepare("SELECT id,payload FROM audit WHERE json_extract(payload,'$.action') IN ('Actualizó categoría','Inicio') ORDER BY id DESC LIMIT 100");
  let listener, pending;
  return {
    onAudit(fn){listener=fn;},
    receipts(){return receipts.all().map(row=>({...JSON.parse(row.payload),id:row.id}));},
    transaction(fn) {
      db.exec('BEGIN IMMEDIATE');
      pending=[];
      try {
        const value=fn();
        db.exec('COMMIT');
        for(const event of pending)queueMicrotask(()=>listener?.(event));
        return value;
      }
      catch(error){db.exec('ROLLBACK'); throw error;} finally {pending=null;}
    },
    audit(event) {
      record.run(JSON.stringify({at:new Date().toISOString(),result:'Correcto',...event}));
      if(pending)pending.push(event);
      else queueMicrotask(()=>listener?.(event));
    },
    events(before=Number.MAX_SAFE_INTEGER) {
      const rows=recent.all(before);
      return {events:rows.slice(0,100).map(row=>({...JSON.parse(row.payload),id:row.id})),
        before:rows.length>100?rows[99].id:null};
    },
    deployments:openDeployments(db),
    get(name) { return JSON.parse(read.get(name)?.payload ?? 'null'); },
    set(name,value) { write.run(name,JSON.stringify(value)); },
  };
}
