import {category,isCertificateAuthority} from './mapPresentation.js';

export function captureData({hosts,services,selection,options}) {
  const active = selection.related.size>0;
  const nodes = services.filter(service=>
    (!active||selection.related.has(service.id)) &&
    (options.includeGateway||!/gateway/i.test(service.name)) &&
    (options.includeCA||!isCertificateAuthority(service)));
  const included = new Set(nodes.map(service=>service.id));
  const links = [...selection.edges.map(edge=>({...edge,kind:'dependency'})),
    ...selection.routes.flatMap(({from,to,via})=>via?[{from,to:via,kind:'route'},{from:via,to,kind:'route'}]:[{from,to,kind:'route'}])]
    .filter(edge=>included.has(edge.from)&&included.has(edge.to));
  return {columns:hosts.map(host=>({...host,nodes:nodes.filter(node=>node.host===host.id)})).filter(host=>host.nodes.length>0),links};
}

function fit(context,text,width) {
  if (context.measureText(text).width<=width) return text;
  let label=text;
  while (label.length && context.measureText(label+'…').width>width) label=label.slice(0,-1);
  return label+'…';
}

export async function downloadMap({columns,links},colors,theme) {
  if (!columns.length) return;
  const imagePath=node=>node.productAsset || (node.icon?'/icons/'+node.icon+'.svg':'/icons/categories/'+category(node)+'.png');
  const images=new Map();
  await Promise.all([...new Set(columns.flatMap(column=>column.nodes.map(imagePath)))].map(path=>new Promise(resolve=>{
    const image=new Image();
    image.onload=()=>{images.set(path,image);resolve();};
    image.onerror=resolve;
    image.src=path;
  })));
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('2d');
  const tile=250, gap=40, outer=30, top=72, row=64;
  const width=outer*2+columns.length*tile+(columns.length-1)*gap;
  const height=top+66+row*Math.max(...columns.map(column=>column.nodes.length));
  const scale=Math.min(2,8192/Math.max(width,height),Math.sqrt(24000000/(width*height)));
  const light=theme==='light';
  canvas.width=Math.ceil(width*scale);
  canvas.height=Math.ceil(height*scale);
  context.scale(scale,scale);
  context.fillStyle=light?'#f3f5f7':'#101719';
  context.fillRect(0,0,width,height);
  context.fillStyle=light?'#182228':'#edf5f5';
  context.font='bold 22px system-ui';
  context.fillText('Infra Map',outer,40);
  const points=new Map();

  columns.forEach((column,index)=>{
    const x=outer+index*(tile+gap);
    context.fillStyle=light?'#fff':'#1c282b';
    context.fillRect(x,top,tile,height-top-outer);
    context.fillStyle=light?'#182228':'#edf5f5';
    context.font='bold 16px system-ui';
    context.fillText(fit(context,column.name,tile-24),x+12,top+24);
    const roles=column.roles?.join(' · ');
    if (roles) {
      context.font='11px system-ui';
      context.fillText(fit(context,roles,tile-24),x+12,top+41);
    }
    column.nodes.forEach((node,nodeIndex)=>{
      const y=top+51+row*nodeIndex;
      points.set(node.id,{x,y,index});
      context.fillStyle=colors[category(node)];
      context.fillRect(x+12,y,tile-24,48);
      const icon=images.get(imagePath(node));
      if (icon) context.drawImage(icon,x+20,y+10,28,28);
      const offset=icon?55:22;
      context.fillStyle='#101719';
      context.font='bold 13px system-ui';
      context.fillText(fit(context,node.name,tile-offset-24),x+offset,y+20);
      context.font='11px system-ui';
      context.fillText(fit(context,node.version||'',tile-offset-24),x+offset,y+36);
    });
  });
  links.forEach(({from,to,kind})=>{
    const a=points.get(from), b=points.get(to);
    if (!a||!b) return;
    const direction=b.index<a.index?-1:1;
    const start=a.x+(direction===1?tile-12:12);
    const end=b.x+(direction===1&&a.index!==b.index?12:tile-12);
    const bend=start+direction*15;
    const color=kind==='route'?'#38c8b7':'#ad8df4';
    const endDirection=a.index===b.index?-1:direction;
    context.strokeStyle=color;
    context.fillStyle=color;
    context.lineWidth=2;
    context.setLineDash(kind==='route'?[5,4]:[]);
    context.beginPath();
    context.moveTo(start,a.y+24);
    context.lineTo(bend,a.y+24);
    context.lineTo(bend,b.y+24);
    context.lineTo(end,b.y+24);
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(end,b.y+24);
    context.lineTo(end-endDirection*7,b.y+20);
    context.lineTo(end-endDirection*7,b.y+28);
    context.fill();
  });
  canvas.toBlob(blob=>{
    if (!blob) return;
    const href=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=href;
    link.download='inframap.app.png';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(href),30000);
  },'image/png');
}
