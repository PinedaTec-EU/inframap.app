import {devices,hostImages,hostImagePath} from '../server/mapPreferences.mjs';

export const catalog = hostImages.map(id=>{
  const device=devices.find(row=>row[0]===id);
  const [,label,category,tags]=device??[id,id[0].toUpperCase()+id.slice(1),'Servidores','rack servidor'];
  return {id,label,category,tags,src:device?'/icons/hosts/preview/'+id+'.png':hostImagePath(id)};
});
export const categories=[...new Set(catalog.map(item=>item.category))];
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();

export function results(items,query,category,page) {
  const term=fold(query);
  const matches=items.filter(item=>(!category||category===item.category)
    &&fold([item.label,item.tags,item.category].join(' ')).includes(term));
  return {total:matches.length,images:matches.slice(page*10,page*10+10)};
}
