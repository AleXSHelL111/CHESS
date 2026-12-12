import html from '../public/index.html';
import css from '../public/styles.css';
import mark from '../public/mark.svg';
import app from '../dist/client/app.js';
import { roomApi } from './api.js';

const pagesOrigin = 'https://alexshell111.github.io';
const publicFiles = new Map([
  ['/', ['text/html; charset=utf-8', html]],
  ['/app.js', ['application/javascript; charset=utf-8', app]],
  ['/styles.css', ['text/css; charset=utf-8', css]],
  ['/mark.svg', ['image/svg+xml', mark]],
]);

async function serveApi(request, url, env) {
  const origin = request.headers.get('origin');
  const pages = origin === pagesOrigin;
  if (origin && origin !== url.origin && !pages) {
    return Response.json({ message: 'Запрос отклонён.' }, { status: 403 });
  }
  if (request.method === 'OPTIONS' && pages) {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': pagesOrigin,
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'Authorization, Content-Type, X-Room-Version',
        'access-control-max-age': '86400',
        vary: 'Origin',
      },
    });
  }

  let response;
  try {
    response = await roomApi(request, url, env.DB);
  } catch (error) {
    console.error(error);
    response = Response.json({ message: 'Комнаты временно недоступны. Попробуйте ещё раз.' }, {
      status: 503,
      headers: { 'cache-control': 'no-store' },
    });
  }
  response.headers.append('Vary', 'Origin');
  if (pages) response.headers.set('Access-Control-Allow-Origin', pagesOrigin);
  return response;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return serveApi(request, url, env);

    const file = publicFiles.get(url.pathname);
    if (!file || !['HEAD', 'GET'].includes(request.method)) return new Response('Страница не найдена', { status: 404 });
    return new Response(request.method === 'HEAD' ? null : file[1], {
      headers: { 'content-type': file[0], 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' },
    });
  },
};
