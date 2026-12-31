export const defaultPreferences = {
  colors:{application:'#3584e4',backend:'#dd9c29',infrastructure:'#1ba99b',observability:'#a888e5'},
  includeGateway:true,includeCA:true,hostOrder:[],roles:{},
};

export function preferenceError(value) {
  if (!value || typeof value!=='object' || Array.isArray(value)) return 'Preferencias inválidas';
  if (!value.colors || !Object.keys(defaultPreferences.colors).every(key=>/^#[\da-f]{6}$/i.test(value.colors[key]))) return 'Colores inválidos';
  if (typeof value.includeGateway!=='boolean'||typeof value.includeCA!=='boolean') return 'Opciones de captura inválidas';
  if (!Array.isArray(value.hostOrder)||value.hostOrder.length>100||new Set(value.hostOrder).size!==value.hostOrder.length||
      value.hostOrder.some(id=>typeof id!=='string'||id.length>100)) return 'Orden de hosts inválido';
  if (!value.roles||typeof value.roles!=='object'||Array.isArray(value.roles)||Object.keys(value.roles).length>100||
      Object.values(value.roles).some(roles=>!Array.isArray(roles)||roles.length>12||
        roles.some(role=>typeof role!=='string'||!role.trim()||role.length>36))) return 'Roles inválidos';
  return null;
}

export const devices = [
  ['gmktec-negro','GMKtec negro','Equipos','mini pc minipc minipcs nucbox'],
  ['gmktec-plata','GMKtec plata','Equipos','mini pc minipc minipcs nucbox plateado'],
  ['mac-mini','Mac mini','Equipos','apple'],
  ['mac-studio','Mac Studio','Equipos','apple'],
  ['nas','NAS','Almacenamiento','discos'],
  ['router','Router','Red','wifi'],
  ['torre','Torre','Equipos','pc'],
  ['portatil','Portátil','Equipos','laptop'],
  ['firewall','Firewall','Red','seguridad'],
  ['rack','Rack','Servidores','servidor'],
  ['nube','Nube','Virtualización','cloud'],
  ['raspberry-pi','Raspberry Pi','Equipos','placa']
];
export const hostImages = [...devices.map(([id])=>id),'original','plata','azul','cobre','prisma','turbina','perla','industrial','laguna','magma'];

export function hostImagePath(image) {
  return image !== 'original' && hostImages.includes(image) ? '/icons/hosts/'+image+'.png' : '/icons/rack.png';
}

export function assignHostImages(hosts,changes,previous={}) {
  const ids=new Set([...hosts.map(h=>h.id),...(changes??[]).filter(c=>c.type==='host').map(c=>c.host)]);
  const assigned=new Map();
  for(const id of ids) {
    const image=previous[id]==='switch'?'gmktec-negro':previous[id];
    if(hostImages.includes(image)) assigned.set(id,image);
  }
  const used=new Set(assigned.values());
  const free=hostImages.filter(image=>!used.has(image));
  for(const id of ids) {
    if(assigned.has(id)) continue;
    const image=free.length ? free.splice(Math.floor(Math.random()*free.length),1)[0]
      : hostImages[Math.floor(Math.random()*hostImages.length)];
    assigned.set(id,image);
  }
  return Object.fromEntries(assigned);
}
