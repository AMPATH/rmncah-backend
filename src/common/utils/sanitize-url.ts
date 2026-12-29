// Only these query parameters may appear in logs.
const SAFE_PARAMS = new Set(['page', 'limit', 'sortBy', 'sortOrder']);

// Short, simple values only, so free text cannot slip through a safe key.
const SAFE_VALUE = /^[\w-]{1,30}$/;

export function sanitizeUrl(url: string): string {
  const [path = '', ...rest] = url.split('?');
  const safe = new URLSearchParams();

  for (const [key, value] of new URLSearchParams(rest.join('?'))) {
    if (SAFE_PARAMS.has(key) && SAFE_VALUE.test(value)) {
      safe.append(key, value);
    }
  }

  const query = safe.toString();

  return query ? `${path}?${query}` : path;
}
