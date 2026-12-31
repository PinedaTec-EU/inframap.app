import {randomUUID} from 'node:crypto';
import {needsImpactReview,retirementImpact} from './retirementImpact.mjs';

export function createChangeStore(storage,inventory,validate,onChanges) {
  let state = storage.get('drafts');

  function replace(revision,changes,actor,context) {
    if (revision !== state.revision) return {status:409,value:state};
    if (!validate(changes)) return {status:400,value:{error:'Borrador inválido'}};
    const before = new Map((state.changes ?? []).map(change => [change.id,change]));
    const after = new Map(changes.map(change => [change.id,change]));
    for (const change of changes) {
      if (change.type !== 'remove') continue;
      const previous = before.get(change.id);
      if (previous?.type === 'remove' && previous.service === change.service &&
          previous.reason === change.reason && previous.impactReviewed === change.impactReviewed) continue;
      if (!change.reason?.trim()) return {status:400,value:{error:'Indica el motivo de la retirada'}};
      const impact = retirementImpact(inventory,change.service);
      if (needsImpactReview(impact) && change.impactReviewed !== inventory.generatedAt) {
        return {status:409,value:{...state,error:'Revisa las conexiones registradas',impact,inventoryRevision:inventory.generatedAt}};
      }
    }
    const nextRevision = state.revision + 1;
    const at = new Date().toISOString();
    const events = [];
    for (const change of changes) {
      const previous = before.get(change.id);
      if (JSON.stringify(previous) !== JSON.stringify(change)) {
        events.push({revision:nextRevision,at,actor,action:previous?'Actualizado':'Añadido',change});
      }
    }
    for (const change of before.values()) {
      if (!after.has(change.id)) events.push({revision:nextRevision,at,actor,action:'Quitado del borrador',change});
    }
    const next = {revision:nextRevision,changes,history:[...(state.history ?? []),...events]};
    const save=()=>{
      storage.set('drafts',next);
      onChanges?.(changes);
      for(const event of events) {
        const {change}=event;
        const old=before.get(change.id);
        storage.audit?.({...context,at,revision:nextRevision,action:event.action+' · '+change.type,
          resource:change.service||change.name||change.host,
          kind:actor==='portal'?'Usuario':'Agente',channel:actor==='portal'?'Portal':'MCP',
          actor:actor==='portal'?process.env.PORTAL_SUPERADMIN_USERNAME:'MCP · escritura',
          from:old && [old.name,old.host,old.version,old.status].filter(Boolean).join(' · '),
          to:after.has(change.id)?[change.name,change.host,change.version,change.status].filter(Boolean).join(' · '):'Retirado'});
      }
    };
    if(storage.transaction) storage.transaction(save); else save();
    state = next;
    return {status:200,value:next};
  }

  return {
    read:() => state,
    replace,
    list:() => ({revision:state.revision,changes:state.changes ?? []}),
    history(afterRevision) {
      const pending = (state.history ?? []).filter(event => event.revision > afterRevision);
      const boundary = pending[99]?.revision;
      const events = boundary === undefined ? pending : pending.filter(event => event.revision <= boundary);
      return {events,nextRevision:events.at(-1)?.revision ?? afterRevision,hasMore:events.length < pending.length};
    },
    write(revision,change,id,context) {
      if (revision !== state.revision) return {error:'Revisión obsoleta',revision:state.revision};
      const changes = state.changes ?? [];
      const previous = changes.find(entry => entry.id === id);
      if (id && (!previous || !['Borrador','Retirada proyectada'].includes(previous.status))) {
        return {error:'La propuesta no existe o no es editable',revision:state.revision};
      }
      const proposal = {...change,id:id ?? randomUUID(),status:change.type === 'remove'?'Retirada proyectada':'Borrador'};
      const next = id ? changes.map(entry => entry.id === id ? proposal : entry) : [...changes,proposal];
      const saved = replace(revision,next,'mcp',context);
      return saved.status === 200 ? {revision:saved.value.revision,change:proposal} : saved.value;
    },
  };
}
