import {history as historicalNotes} from './releaseCatalogue.mjs';

// Keep persisted Spanish audit keys stable. Translate only known display labels.
const labels=new Map(Object.entries({
  Servicio:'Service',Servidor:'Server',Componente:'Component',Conexión:'Connection',Ruta:'Route',
  Categoría:'Category',Puerto:'Port',Estado:'State',Requisitos:'Requirements',Sistema:'Operating system',
  Núcleos:'Cores',Hilos:'Threads',Memoria:'Memory',Discos:'Disks',Dominio:'Domain',Trayecto:'Path',
  Aplicaciones:'Applications',Infraestructura:'Infrastructure',Monitorización:'Monitoring',Declarado:'Declared',
  Borrador:'Draft',Retirado:'Removed','Retirada proyectada':'Planned removal',
  'Pendiente de confirmación':'Awaiting confirmation','Confirmado en demo':'Confirmed in demo',
  'MCP · escritura':'MCP · write',Añadido:'Added',Actualizado:'Updated','Quitado del borrador':'Removed from draft'
}));
const labelFor=input=>labels.get(input)??input;
function proposalText(input){
  const parts=String(input??'').split(' · ');
  parts[parts.length-1]=labelFor(parts.at(-1));
  return parts.join(' · ');
}

function value(input,max=150){
  const text=String(input??'').replace(/\s+/gu,' ').trim().replaceAll('<','‹').replaceAll('>','›');
  return text.length>max?text.slice(0,max-1).toWellFormed()+'…':text;
}
function transition(from,to){
  return [value(from)||'unspecified',value(to)||'unspecified'].join(' → ');
}
const plain=text=>({type:'plain_text',text,emoji:false});
const section=text=>({type:'section',text:plain(text)});
function message(title,rows,context='Infra Map'){
  return {
    text:[title.includes('Infra Map')?title:'Infra Map · '+title,...rows.map(r=>r.text),context!=='Infra Map'?context:'']
      .filter(Boolean).join('\n').slice(0,3500).toWellFormed(),
    blocks:[
      {type:'header',text:plain(value(title,145))},
      ...rows.flatMap(r=>r.blocks??[section(r.text)]),
      ...(context?[{type:'context',elements:[plain(context)]}]:[])
    ]
  };
}
export function trialMessage(){
  return message('💬 Slack test received',[{text:'Infra Map can post to this channel. This test does not save settings or enable notifications.'}]);
}
export function auditMessage(e){
  const proposal=/^(Añadido|Actualizado|Quitado del borrador) · /.test(e.action);
  const deployment=e.action==='Confirmación de despliegue';
  if(!proposal&&!deployment)return;
  const title=proposal?(e.action.startsWith('Quitado')?'📝 Proposal discarded':'📝 Proposal · Pending changes'):'✅ Deployment confirmed';
  const actor=value(e.agent||labelFor(e.actor));
  const [action,kind]=e.action.split(' · ');
  const repo=value(e.repository);
  const details=[
    proposal&&value(labelFor(action)+' · '+kind),value(e.serviceName||e.resource||e.instance),e.host&&'Server · '+value(e.host),
    deployment&&e.to&&'Version · '+value(e.to),
    proposal&&e.from&&transition(proposalText(e.from),proposalText(e.to)),proposal&&!e.from&&value(proposalText(e.to)),
    actor&&actor!==repo&&'Source · '+actor,repo&&'Repository · '+repo
  ].filter(Boolean);
  return message(title,details.length?[{text:details.join('\n')}]:[]);
}

function prRow({number,title,summary}){
  const url='https://github.com/PinedaTec-EU/inframap.app/pull/'+number;
  const icon=/PIM-B-/.test(title)?'🐛':/PIM-F-/.test(title)?'✨':'🔧';
  const label=value(title,200);
  const copy=value(summary,280);
  // Only the fixed repository URL is a link. Authored copy is literal rich text.
  const elements=[{type:'text',text:icon+' '},{type:'link',url,text:'#'+number},
    {type:'text',text:' '+label,style:{bold:true}}];
  if(copy)elements.push({type:'text',text:'\n'+copy});
  return {text:[icon+' #'+number+' '+label,copy].filter(Boolean).join('\n'),
    blocks:[{type:'rich_text',elements:[{type:'rich_text_section',elements}]}]};
}
function pages(title,rows,context){
  const result=[];
  let page=[],size=0;
  for(const row of rows){
    if(page.length&&(page.length===5||size+row.text.length>3150)){
      result.push(message(title,page,context));
      page=[];size=0;
    }
    page.push(row);
    size+=row.text.length+1;
  }
  if(page.length)result.push(message(title,page,context));
  return result;
}
export function releaseMessages(previous,version,server,notes=historicalNotes){
  if(!previous||!version||previous===version)return [];
  const start=notes.findLastIndex(n=>n.version===previous);
  const end=notes.findLastIndex(n=>n.version===version);
  const prs=start>=0&&end>start?notes.slice(start+1,end+1).reverse().map(prRow):[];
  const rows=[{text:[server&&'Server · '+value(server),'Version · '+transition(previous,version)].filter(Boolean).join('\n')}];
  if(prs.length)rows.push({text:'📦 What’s new · '+prs.length+(prs.length===1?' PR':' PRs')});
  const title='🚀 Infra Map '+value(version,80)+' started';
  return [message(title,[...rows,...prs.slice(0,5)]),...pages('📦 More changes · Infra Map',prs.slice(5))];
}

const inventoryContext=null;
const kinds={
  Servicio:['⚙️','Service'],Servidor:['🖥️','Server'],Componente:['🧩','Component'],
  Conexión:['🔗','Connection'],Ruta:['🌐','Route']
};
const actions=['added','updated','removed'];
const icons=['🟢','🔄','🔴'];
const literal=(text,style)=>({type:'text',text,...(style?{style}:{})});
const bold={bold:true},code={code:true};

const databases=new Map([['sqlite','SQLite'],['mongodb','MongoDB'],['postgresql','PostgreSQL']]);
function requirements(input){
  return typeof input==='string'?input.split(', ').map(name=>databases.get(name)??name).join(', '):input;
}
function defaults(key,v){
  return (key==='Categoría'&&labelFor(v)==='Applications')||(key==='Estado'&&labelFor(v)==='Declared');
}

// Explicit newlines in rich text survive Slack rendering. Values never become markup.
function inventoryRow(lines){
  const elements=[];
  for(const line of lines){
    if(!line.length)continue;
    if(elements.length)elements.push(literal('\n'));
    elements.push(...line);
  }
  return {text:elements.map(e=>e.text).join(''),
    blocks:[{type:'rich_text',elements:[{type:'rich_text_section',elements}]}]};
}
function fieldLine(icon,label,to,from,technical=true){
  const parts=[literal(icon+' '),literal(label+': ',bold)];
  const format=v=>literal(value(v,105)||'none',technical?code:undefined);
  if(from!==undefined)parts.push(format(from),literal(' → '));
  const current=format(to);
  if(from!==undefined)current.style={...current.style,bold:true};
  parts.push(current);
  return parts;
}
function changeRow({s,op,before},includeTitle,showRepo=false){
  const [,kind]=kinds[s.kind]??['📦','Resource'];
  const title=icons[op]+' '+kind+' '+actions[op]+': '+value(s.name);
  const lines=includeTitle||title.length>145?[[literal(title,bold)]]:[];
  function field(icon,label,from,to,technical=true,always=false){
    if(before&&from!==to)lines.push(fieldLine(icon,label,to,from??'none',technical));
    else if((!before||always)&&value(to))lines.push(fieldLine(icon,label,to,undefined,technical));
  }
  if(before)field('📝','Name',before.name,s.name);
  field('🖥️','Server',before?.host,s.host,true,true);
  field('🏷️',op===2?'Last version':'Version',before?.version,s.version);
  if(op!==2||s.kind!=='Servicio'){
    const labelsByKey={Categoría:['📂','Category'],Estado:['📋','Status'],Requisitos:['🗄️','Requirements'],
      Dominio:['🌐','Domain'],Trayecto:['🔗','Path'],Puerto:['🔌','Port']};
    for(const key of new Set([...Object.keys(before?.fields??{}),...Object.keys(s.fields??{})])){
      const [symbol,label]=labelsByKey[key]??['🔹',labelFor(key)];
      const human=['Categoría','Estado'].includes(key);
      if(!before&&s.kind==='Servicio'&&defaults(key,s.fields[key]))continue;
      const display=v=>human?labelFor(v):key==='Requisitos'?requirements(v):v;
      field(symbol,label,display(before?.fields?.[key]),display(s.fields?.[key]),!human);
    }
  }
  if(showRepo&&s.repo)lines.push([literal(value(s.repo))]);
  return {title,...inventoryRow(lines)};
}
// A compact batch must not hide host, version, or non-default attributes.
function additions(changes){
  const services=changes.filter(c=>c.s.kind==='Servicio').map(c=>c.s);
  const links=changes.filter(c=>c.s.kind==='Conexión').map(c=>c.s);
  if(!services.length||services.length+links.length!==changes.length)return;
  const {host,version}=services[0];
  if(services.some(s=>s.host!==host||s.version!==version||
    Object.entries(s.fields??{}).some(([k,v])=>k!=='Requisitos'&&!defaults(k,v))))return;
  const common=[];
  if(host)common.push(fieldLine('🖥️','Server',host));
  if(version)common.push(fieldLine('🏷️','Version',version));
  const rows=common.length?[inventoryRow(common)]:[];
  const items=services.map((s,i)=>{
    const req=requirements(s.fields?.Requisitos);
    const line=[literal((i+1)+'. '),literal(value(s.name),code)];
    if(req)line.push(literal(' · '+value(req)));
    return line;
  });
  rows.push(inventoryRow([countLine('⚙️','Service','added',items.length),...items]));
  if(links.length){
    const paths=[countLine('🔗','Connection','added',links.length)];
    for(const link of links){
      const ends=link.name.split(' → ');
      if(ends.length!==2)return;
      const names=ends.map(end=>host&&end.endsWith(' ('+host+')')?end.slice(0,-host.length-3):end);
      const line=[literal(value(names[0]),code),literal(' → '),literal(value(names[1]),code)];
      const path=link.fields?.Trayecto;
      if(path)line.push(literal(' · '+value(path).replace(/^(https?|tcp|udp)$/i,x=>x.toUpperCase())));
      paths.push(line);
    }
    rows.push(inventoryRow(paths));
  }
  return rows;
}
function countLine(symbol,kind,action,count){
  return [literal(symbol+' '),literal(kind+(count===1?'':'s')+' '+action+': '+count,bold)];
}

export function inventoryMessages(changes){
  if(!changes.length)return [];
  if(changes.length===1){
    const row=changeRow(changes[0],false);
    return [message(row.title,row.text?[row]:[],inventoryContext)];
  }
  const repos=new Set(changes.map(c=>c.s.repo));
  const repo=repos.size===1?[...repos][0]:null;
  const op=changes.every(c=>c.op===changes[0].op)?changes[0].op:1;
  const title=icons[op]+' Inventory updated: '+(repo?value(repo.split('/').at(-1),110):changes.length+' changes');
  const details=changes.map(c=>changeRow(c,true,!repo));
  if(changes.length<=8){
    const rows=(repo&&op===0?additions(changes):null)??details;
    if(rows.reduce((n,r)=>n+r.text.length+1,0)<=3150)return [message(title,rows,inventoryContext)];
  }
  const hosts=new Set(changes.map(c=>c.s.host).filter(Boolean));
  const lines=[];
  if(hosts.size===1)lines.push(fieldLine('🖥️','Server',[...hosts][0]));
  for(const [key,[symbol,kind]] of Object.entries(kinds)){
    actions.forEach((action,op)=>{
      const count=changes.filter(c=>c.s.kind===key&&c.op===op).length;
      if(count)lines.push(countLine(symbol,kind,action,count));
    });
  }
  if(changes.length>15){
    const groups=new Map();
    for(const {s} of changes){
      const key=[labelFor(s.kind),s.host,s.repo].filter(Boolean).join(' · ');
      groups.set(key,(groups.get(key)??0)+1);
    }
    for(const [key,count] of [...groups].slice(0,15)){
      lines.push([literal('• '+value(key,110)+' × '+count)]);
    }
    if(groups.size>15)lines.push([literal('… '+(groups.size-15)+' more groups')]);
  }
  lines.push([literal('🧵 View details in thread')]);

  return [message(title,[inventoryRow(lines)],inventoryContext),
    ...pages('📦 Inventory details',details,inventoryContext)];
}
