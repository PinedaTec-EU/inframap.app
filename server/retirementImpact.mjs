export function retirementImpact(snapshot,id) {
  const edges = (snapshot.repositories ?? []).flatMap(repo=>repo.edges ?? []);
  return {
    consumers:[...new Set(edges.filter(edge=>edge.to===id).map(edge=>edge.from))],
    dependencies:[...new Set(edges.filter(edge=>edge.from===id).map(edge=>edge.to))],
    routes:(snapshot.routes ?? []).filter(route=>[route.from,route.via,route.to].includes(id)),
  };
}

export function needsImpactReview({consumers,dependencies,routes}) {
  return consumers.length+dependencies.length+routes.length>0;
}
