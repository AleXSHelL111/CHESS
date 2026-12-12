import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

await build({
  entryPoints: ['src/client.js'],
  outfile: 'dist/client/app.js',
  bundle: true,
  minify: true,
  target: 'es2022',
});

if (process.argv.includes('--pages')) {
  const apiOrigin = new URL(process.env.DVA_HODA_API_ORIGIN || 'https://dva-hoda.rightdandelion1.chatgpt.site').origin;
  const html = await readFile('public/index.html', 'utf8');
  await mkdir('dist/pages', { recursive: true });
  await Promise.all([
    writeFile('dist/pages/index.html', html.replace('name="game-api" content=""', 'name="game-api" content="' + apiOrigin + '"')),
    cp('dist/client/app.js', 'dist/pages/app.js'),
    cp('public/styles.css', 'dist/pages/styles.css'),
    cp('public/mark.svg', 'dist/pages/mark.svg'),
    writeFile('dist/pages/.nojekyll', ''),
  ]);
  process.exit(0);
}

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
        return { contents: await readFile(path, 'utf8'), loader: 'text' };
      });
    },
  }],
});

await mkdir('dist/.openai', { recursive: true });
await cp('.openai/hosting.json', 'dist/.openai/hosting.json');
await rm('dist/drizzle', { recursive: true, force: true });
await cp('drizzle', 'dist/drizzle', { recursive: true });
