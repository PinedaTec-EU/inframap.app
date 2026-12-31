export {category,categoryLabels} from '../server/categories.mjs';
export function isCertificateAuthority(service) {
  return /(?:^|[\s_-])ca(?:[\s_-]|$)|certificate authority/i.test(service.name);
}

export function orderedHosts(hosts, order) {
  const rank = new Map(order.map((id,index)=>[id,index]));
  return [...hosts].sort((a,b)=>(rank.get(a.id)??order.length)-(rank.get(b.id)??order.length));
}

export function mapSelection(snapshot, selectedService, selectedRepo) {
  const main = new Set(selectedService ? [selectedService] : selectedRepo?.cards ?? []);
  const edges = selectedService
    ? snapshot.repositories.flatMap(repo=>repo.edges).filter(edge=>main.has(edge.from)||main.has(edge.to))
    : selectedRepo?.edges ?? [];
  const routes = (snapshot.routes ?? []).filter(route=>[route.from,route.via,route.to].some(id=>main.has(id)));
  const related = new Set([...main,...edges.flatMap(edge=>[edge.from,edge.to]),
    ...routes.flatMap(route=>[route.from,route.via,route.to].filter(Boolean))]);
  return {related,edges,routes};
}

// A capability belongs to its service. Never infer it from adjacent nodes.
export function embeddedStorage(service) {
  return Array.isArray(service.requirements) && service.requirements.includes('sqlite')
    ? 'SQLite embebido' : null;
}
