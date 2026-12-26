import { onRequestPost } from './functions/api/solve.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/api/solve') {
      if (request.method === 'POST') {
        return onRequestPost({ request, env, ctx });
      }
      return new Response(
        JSON.stringify({ error: 'Method Not Allowed' }),
        {
          status: 405,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Allow': 'POST'
          }
        }
      );
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  }
};
