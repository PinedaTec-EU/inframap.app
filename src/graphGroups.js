import {groups,label} from './workspace.js';
import {embeddedStorage} from './mapPresentation.js';

export function componentName(service,app){
  const name=label(service);
  const suffix=name.slice(app.length);
  const part=name.toLowerCase().startsWith(app.toLowerCase()) && /^[-_. ]/.test(suffix)
    ? suffix.replace(/^[-_. ]+/,'') : name;
  if(!part)return name;
  return /^api$/i.test(part)?'API':part[0].toUpperCase()+part.slice(1);
}

function block(group,ranks,closed){
  const grouped=group.items.length>1;
  const folded=grouped&&closed.has(group.id);
  const columns=new Map();
  for(const item of group.items){
    const rank=ranks.get(item.id);
    if(!columns.has(rank))columns.set(rank,[]);
    columns.get(rank).push(item);
  }
  const levels=[...columns.keys()].sort((a,b)=>a-b);
  const children=[];
  let height=0;
  // Retain internal route order when an application spans multiple ranks.
  if(!folded)levels.forEach((level,index)=>{
    let y=0;
    for(const item of columns.get(level)){
      const h=(grouped?70:94)+(embeddedStorage(item)?24:0);
      children.push({item,x:index*296,y,h});
      y+=h+12;
    }
    height=Math.max(height,y-12);
  });
  return {group,grouped,folded,children,rank:levels[0],
    width:grouped?256+(folded?0:(levels.length-1)*296):216,
    height:folded?56:height+(grouped?82:0)};
}

export function graphGroups(graph,closed){
  const ranks=new Map(graph.positions.map(({service,x})=>[service.id,x]));
  const columns=new Map();
  const aliases=new Map();
  for(const group of groups(graph.positions.map(p=>p.service))){
    const box=block(group,ranks,closed);
    if(!columns.has(box.rank))columns.set(box.rank,[]);
    columns.get(box.rank).push(box);
    if(box.folded)for(const item of group.items)aliases.set(item.id,group.id);
  }
  const frames=[],cards=[];
  let x=0;
  for(const [,boxes] of [...columns].sort(([a],[b])=>a-b)){
    let y=-(boxes.reduce((sum,b)=>sum+b.height+24,0)-24)/2;
    for(const {group,children,grouped,folded,width,height} of boxes){
      if(grouped)frames.push({group,folded,width,height,x,y});
      for(const child of children){
        cards.push({item:child.item,app:grouped?group.name:null,
          x:x+child.x+(grouped?20:0),y:y+child.y+(grouped?64:0),height:child.h});
      }
      y+=height+24;
    }
    x+=Math.max(...boxes.map(b=>b.width))+96;
  }
  const links=new Map();
  for(const edge of graph.connections){
    const from=aliases.get(edge.from)??edge.from;
    const to=aliases.get(edge.to)??edge.to;
    if(from===to&&aliases.has(edge.from))continue;
    links.set(JSON.stringify([from,to,edge.kind]),{...edge,from,to});
  }
  return {frames,cards,links:[...links.values()]};
}
