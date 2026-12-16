export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const headers = {
      'Cache-Control': 'no-store',
      Vary: 'Origin',
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
    };
    const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (!env.APP_URL || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET)
      return respond({ error: 'Not configured' }, 503);
    const app = new URL(env.APP_URL);
    if (app.protocol !== 'https:' || origin !== app.origin)
      return respond({ error: 'Forbidden' }, 403);
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    if (new URL(request.url).pathname !== '/token') return respond({ error: 'Not found' }, 404);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);
    if (!request.headers.get('Content-Type')?.startsWith('application/json'))
      return respond({ error: 'Invalid content type' }, 415);
    try {
      const raw = await request.text();
      if (raw.length > 4096) return respond({ error: 'Request too large' }, 413);
      const { code, code_verifier, redirect_uri } = JSON.parse(raw);
      if (
        typeof code !== 'string' ||
        !code ||
        code.length > 256 ||
        typeof code_verifier !== 'string' ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(code_verifier) ||
        redirect_uri !== app.href
      )
        return respond({ error: 'Invalid request' }, 400);
      const result = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        redirect: 'error',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code,
          code_verifier,
          redirect_uri,
        }),
      });
      const data = await result.json();
      if (!result.ok || typeof data.access_token !== 'string')
        return respond({ error: 'Exchange rejected' }, 401);
      return respond({ access_token: data.access_token });
    } catch {
      return respond({ error: 'Exchange failed' }, 502);
    }
  },
};
