import { createServer } from 'node:http';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';

await import('./build.mjs');
const { default: worker } = await import('../dist/server/index.js');

await mkdir('.data', { recursive: true });
const database = new DatabaseSync(process.env.DVA_HODA_DB || '.data/rooms.sqlite');
database.exec('CREATE TABLE IF NOT EXISTS applied_migrations (file TEXT PRIMARY KEY)');
for (const file of (await readdir('drizzle')).filter((name) => name.endsWith('.sql')).sort()) {
  if (database.prepare('SELECT file FROM applied_migrations WHERE file = ?').get(file)) continue;
  database.exec('BEGIN');
  try {
    database.exec(await readFile('drizzle/' + file, 'utf8'));
    database.prepare('INSERT INTO applied_migrations VALUES (?)').run(file);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

const DB = {
  prepare(sql) {
    return {
      bind(...values) {
        const statement = database.prepare(sql);
        return {
          first: async () => statement.get(...values),
          run: async () => ({ meta: statement.run(...values) }),
        };
      },
    };
  },
};

const flags = process.argv.slice(2);
const portIndex = flags.indexOf('--port');
const hostIndex = flags.indexOf('--host');
const port = portIndex >= 0 ? Number(flags[portIndex + 1]) : Number(process.env.PORT || 3000);
const host = hostIndex >= 0 ? flags[hostIndex + 1] : '0.0.0.0';

createServer(async (incoming, outgoing) => {
  try {
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    const upstream = headers.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
    const origin = upstream + '://' + (headers.get('host') || 'localhost:' + port);
    const options = { method: incoming.method, headers };
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      options.body = Readable.toWeb(incoming);
      options.duplex = 'half';
    }
    const response = await worker.fetch(new Request(new URL(incoming.url, origin), options), { DB });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end('Internal server error');
  }
}).listen(port, host, () => console.log('Два хода · http://' + host + ':' + port));
