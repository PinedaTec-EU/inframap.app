// Expanded children follow their parent, so the most specific row wins.
export function hostPaths(root,bounds,connections){
  if(!connections.length)return [];
  const endpoints=new Map();
  for(const button of root.querySelectorAll('.service-link[data-ids]')){
    const row=button.closest('.rack-row');
    const lane=row.closest('.instances');
    const box=row.getBoundingClientRect(),clip=lane.getBoundingClientRect();
    const y=box.top+box.height/2;
    const endpoint=y<clip.top||y>clip.bottom?null:{
      lane,left:box.left-bounds.left,right:box.right-bounds.left,
      y:y-bounds.top,top:clip.top-bounds.top+5
    };
    for(const id of JSON.parse(button.dataset.ids))endpoints.set(id,endpoint);
  }
  const paths=new Set();
  for(const {from,to} of connections){
    const a=endpoints.get(from),b=endpoints.get(to);
    if(!a||!b||a===b)continue;
    const right=a.left<b.left;
    if(a.lane===b.lane){
      paths.add(`M ${a.right} ${a.y} h 8 V ${b.y} H ${b.right}`);
    }else{
      const x=right?a.right:a.left,end=right?b.left:b.right;
      const offset=right?8:-8;
      // Cross intervening columns in the padding below the host titles.
      paths.add(`M ${x} ${a.y} h ${offset} V ${a.top} H ${end-offset} V ${b.y} H ${end}`);
    }
  }
  return [...paths];
}
