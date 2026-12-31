export const serviceIcons = {
  portal:'Portal',
  api:'API',
  worker:'Worker',
  database:'Base de datos',
  queue:'Cola',
  cache:'Caché',
  gateway:'Gateway',
  mail:'Correo',
  storage:'Almacenamiento',
  monitoring:'Monitorización',
  service:'Servicio',
  dns:'DNS',
  vault:'Bóveda de secretos',
  identity:'Identidad',
  auth:'Autenticación',
  certificate:'Certificados',
  firewall:'Cortafuegos',
  vpn:'VPN',
  proxy:'Proxy',
  router:'Enrutador',
  balancer:'Balanceador',
  agent:'Agente',
  scheduler:'Programador',
  webhook:'Webhook',
  events:'Eventos',
  stream:'Streaming',
  search:'Búsqueda',
  logs:'Registros',
  metrics:'Métricas',
  alerts:'Alertas',
  backup:'Copias de seguridad',
  files:'Archivos',
  registry:'Registro de paquetes',
  container:'Contenedor',
  cluster:'Clúster',
  pipeline:'Pipeline',
  git:'Repositorio Git',
  terminal:'Terminal',
  app:'Aplicación',
  mobile:'Aplicación móvil',
  map:'Mapa de infraestructura',
  ai:'Inteligencia artificial',
  docs:'Documentación',
  analytics:'Analítica',
  dashboard:'Panel',
};

export const iconGroups = {
  'Aplicaciones':['portal','api','worker','app','mobile','map','ai','docs','analytics','dashboard','service'],
  'Datos y mensajería':['database','queue','cache','storage','events','stream','search','backup','files'],
  'Red y comunicaciones':['gateway','mail','dns','proxy','router','balancer','webhook'],
  'Seguridad':['vault','identity','auth','certificate','firewall','vpn'],
  'Operaciones':['monitoring','agent','scheduler','logs','metrics','alerts','registry','container','cluster','pipeline','git','terminal'],
};

export function resolveIcon(service) {
  if(Object.hasOwn(serviceIcons,service.serviceIcon)) return service.serviceIcon;
  if(service.productAsset || service.icon || service.applicationGroup) return null;
  const name=service.name.toLowerCase();
  if(/mailpit|email outbox/.test(name)) return 'mail';
  // The shared inventory owns module artwork, including kube_state_metrics.
  if(service.id?.includes(':module.')) return name.includes('gateway')?'gateway':null;
  const suffix=name.split(/[-_. ]/).at(-1);
  if(suffix==='workers') return 'worker';
  if(suffix==='web') return 'portal';
  if(Object.hasOwn(serviceIcons,suffix)) return suffix;
  if(name.includes('gateway')) return 'gateway';
  return 'service';
}
