export const categoryLabels = {
  application:'Aplicaciones', backend:'Backend', infrastructure:'Infraestructura', observability:'Monitorización',
};

export function category(service) {
  if (Object.hasOwn(categoryLabels,service.category)) return service.category;
  const name = service.name;
  if (/grafana|prometheus|loki|alertmanager|exporter|metrics|alloy/i.test(name)) return 'observability';
  if (/mongodb|postgres|rabbitmq|nats|redis|docling/i.test(name)) return 'backend';
  if (/gateway|traefik|adguard|acme|cert manager|tailscale|headroom|^ca\b/i.test(name)) return 'infrastructure';
  return 'application';
}
