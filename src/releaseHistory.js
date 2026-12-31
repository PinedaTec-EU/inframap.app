const valid=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
function compare(a,b){
  const right=b.split('.').map(Number);
  return a.split('.').reduce((result,n,i)=>result||Number(n)-right[i],0);
}

export function presentation({version,changes},stored,freshLogin=false){
  const previous=valid(stored?.version)?stored:null;
  const same=previous?.version===version;
  const rollback=previous&&compare(previous.version,version)>0;
  const baseline=same&&valid(previous.baseline)&&compare(previous.baseline,version)<0
    ?previous.baseline:previous&&!same&&!rollback?previous.version:null;
  const preference={version,baseline,muted:same&&previous.muted===true};
  const groups=new Map([['latest',[]]]);
  for(const entry of [...changes].reverse()){
    if(!valid(entry.version)||compare(entry.version,version)>0)continue;
    if(baseline?compare(entry.version,baseline)>0:entry.version===version)groups.get('latest').push(entry);
    const group=entry.version.split('.').slice(0,2).join('.');
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(entry);
  }
  return {groups,preference,rollback:!!rollback,automatic:freshLogin&&!rollback&&!preference.muted&&groups.get('latest').length>0};
}
