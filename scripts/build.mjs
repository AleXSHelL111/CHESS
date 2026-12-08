import { cp, mkdir, rm } from 'node:fs/promises';
import { build } from 'esbuild';

await build({
  entryPoints: ['src/client.js'],
  outfile: 'dist/client/app.js',
  bundle: true,
  minify: true,
  target: 'es2022',
});

await build({
  entryPoints: ['src/worker.js'],
  outfile: 'dist/server/index.js',
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  loader: { '.html': 'text', '.css': 'text', '.svg': 'text' },
  plugins: [{
    name: 'embed-browser-bundle',
    setup(build) {
      build.onLoad({ filter: /dist\/client\/app\.js$/ }, async ({ path }) => {
        const { readFile } = await import('node:fs/promises');
        return { contents: await readFile(path, 'utf8'), loader: 'text' };
      });
    },
  }],
});

await mkdir('dist/.openai', { recursive: true });
await cp('.openai/hosting.json', 'dist/.openai/hosting.json');
await rm('dist/drizzle', { recursive: true, force: true });
await cp('drizzle', 'dist/drizzle', { recursive: true });
