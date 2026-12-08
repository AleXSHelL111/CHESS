import html from '../public/index.html';
import css from '../public/styles.css';
import mark from '../public/mark.svg';
import app from '../dist/client/app.js';
import { roomApi } from './api.js';

const publicFiles = new Map([
  ['/', ['text/html; charset=utf-8', html]],
  ['/app.js', ['application/javascript; charset=utf-8', app]],
  ['/styles.css', ['text/css; charset=utf-8', css]],
  ['/mark.svg', ['image/svg+xml', mark]],
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await roomApi(request, url, env.DB);
      } catch (error) {
        console.error(error);
        return Response.json({ message: 'Комнаты временно недоступны. Попробуйте ещё раз.' }, {
          status: 503,
          headers: { 'cache-control': 'no-store' },
        });
      }
    }

    const file = publicFiles.get(url.pathname);
    if (!file || !['HEAD', 'GET'].includes(request.method)) return new Response('Страница не найдена', { status: 404 });
    return new Response(request.method === 'HEAD' ? null : file[1], {
      headers: { 'content-type': file[0], 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' },
    });
  },
};
