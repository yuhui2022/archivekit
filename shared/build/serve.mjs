// Static file server for local preview of dist/ (design section 7).
//
//   node shared/build/serve.mjs [--base /archivekit] [--dir dist] [--port 8080]
//
// --base serves the folder under a sub-path, the way GitHub Pages does, so
// relative-URL mistakes show up locally. It is a development convenience only.
// The deployed site never uses it. Build-time tooling, not copied to dist/.
import { createServer } from 'node:http';
import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** "archivekit", "/archivekit/" and "/archivekit" all become "/archivekit". "" and "/" become "". */
export function normalizeBase(base) {
  const trimmed = String(base ?? '').replace(/^\/+|\/+$/g, '');
  return trimmed === '' ? '' : `/${trimmed}`;
}

/**
 * Create the server (not yet listening).
 * @param {{ root: string, base?: string }} options
 */
export function createStaticServer({ root, base = '' }) {
  const rootDir = path.resolve(root);
  const prefix = normalizeBase(base);

  const reply = (res, status, text, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(text);
  };

  return createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return reply(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    }

    const rawUrl = req.url ?? '/';
    const queryAt = rawUrl.search(/[?#]/);
    const rawPath = queryAt === -1 ? rawUrl : rawUrl.slice(0, queryAt);
    const query = queryAt !== -1 && rawUrl[queryAt] === '?' ? rawUrl.slice(queryAt).split('#')[0] : '';

    let pathname;
    try {
      pathname = decodeURIComponent(rawPath);
    } catch {
      return reply(res, 400, 'Bad request');
    }
    if (!pathname.startsWith('/') || pathname.includes('\0') || pathname.includes('\\')) {
      return reply(res, 400, 'Bad request');
    }

    // The base itself redirects to base + "/".
    if (prefix !== '' && pathname === prefix) {
      return reply(res, 301, 'Moved', { Location: `${prefix}/${query}` });
    }
    if (prefix !== '' && !pathname.startsWith(`${prefix}/`)) {
      return reply(res, 404, `Not found. This server serves ${prefix}/`);
    }

    const relative = pathname.slice(prefix.length);
    const target = path.resolve(rootDir, `.${relative}`);
    if (target !== rootDir && !target.startsWith(rootDir + path.sep)) return reply(res, 404, 'Not found');

    let file = target;
    let stat = existsSync(file) ? statSync(file) : null;
    if (stat?.isDirectory()) {
      if (!pathname.endsWith('/')) return reply(res, 301, 'Moved', { Location: `${pathname}/${query}` });
      file = path.join(file, 'index.html');
      stat = existsSync(file) ? statSync(file) : null;
    }
    if (!stat?.isFile()) return reply(res, 404, 'Not found');

    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

function parseArgs(args) {
  const options = { base: '', dir: 'dist', port: 8080 };
  for (let i = 0; i < args.length; i++) {
    const name = args[i];
    const value = args[++i];
    if (value === undefined) throw new Error(`${name} needs a value`);
    if (name === '--base') options.base = value;
    else if (name === '--dir') options.dir = value;
    else if (name === '--port') options.port = Number(value);
    else throw new Error(`unknown option ${name}`);
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    throw new Error('--port must be a whole number from 0 to 65535');
  }
  return options;
}

// Run when started as `node shared/build/serve.mjs`, not when imported by a test.
const entry = process.argv[1];
if (entry && existsSync(entry) && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const root = path.resolve(options.dir);
    if (!existsSync(root)) throw new Error(`${options.dir} does not exist. Run "npm run build" first.`);
    const server = createStaticServer({ root, base: options.base });
    server.listen(options.port, '127.0.0.1', () => {
      const prefix = normalizeBase(options.base);
      console.log(`Serving ${options.dir} at http://127.0.0.1:${server.address().port}${prefix}/`);
    });
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exitCode = 1;
  }
}
