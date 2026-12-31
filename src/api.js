export async function portalFetch(path, options) {
  const response = await fetch(path,{cache:'no-store',...options});
  if (response.status === 401) window.dispatchEvent(new Event('session-expired'));
  return response;
}
