// Short-lived, tab-local GET cache shared by report pages. Keep response headers
// (including snapshot age) and never retain failures or mutation responses.
const responses = new Map<string, { response: Response; expires: number }>();
const pending = new Map<string, Promise<Response>>();

export async function query(url: string): Promise<Response> {
  const force = new URL(url, 'http://localhost').searchParams.get('force') === '1';
  const cached = responses.get(url);
  if (!force && cached && cached.expires > Date.now()) return cached.response.clone();
  let request = pending.get(url);
  if (!request) {
    request = fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(300_000) }).then(response => {
      if (response.ok && !force && response.headers.get("X-AFSS-Stale") !== "1") {
        if (responses.size >= 64) responses.delete(responses.keys().next().value!);
        responses.set(url, { response: response.clone(), expires: Date.now() + 30_000 });
      }
      if (force) responses.clear();
      return response;
    }).finally(() => pending.delete(url));
    pending.set(url, request);
  }
  return (await request).clone();
}
