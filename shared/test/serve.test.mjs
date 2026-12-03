import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStaticServer, normalizeBase } from '../build/serve.mjs';

let tmp;
let server;
let port;

before(async () => {
  tmp = mkdtempSync(path.join(tmpdir(), 'archivekit-serve-'));
  const root = path.join(tmp, 'site');
  mkdirSync(path.join(root, 'apps', 'a', 'data'), { recursive: true });
  writeFileSync(path.join(root, 'index.html'), '<h1>home</h1>');
  writeFileSync(path.join(root, 'apps', 'a', 'index.html'), '<h1>app a</h1>');
  writeFileSync(path.join(root, 'apps', 'a', 'data', 'x.json'), '{"a":1}');
  writeFileSync(path.join(root, 'apps', 'a', 'data', 'x.csv'), 'h\r\n1\r\n');
  writeFileSync(path.join(tmp, 'secret.txt'), 'outside the root');
  server = createStaticServer({ root, base: '/archivekit' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(tmp, { recursive: true, force: true });
});

// Send a request with the path exactly as given (fetch would normalise "..").
function get(rawPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: rawPath, method }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('serve: files and index pages are served under the base', async () => {
  const home = await get('/archivekit/');
  assert.equal(home.status, 200);
  assert.equal(home.body, '<h1>home</h1>');
  assert.equal(home.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal((await get('/archivekit/apps/a/')).body, '<h1>app a</h1>');
  assert.equal((await get('/archivekit/apps/a/data/x.json')).headers['content-type'], 'application/json; charset=utf-8');
  assert.equal((await get('/archivekit/apps/a/data/x.csv')).headers['content-type'], 'text/csv; charset=utf-8');
  assert.equal((await get('/archivekit/apps/a/data/x.json?v=1')).status, 200);
});

test('serve: the base and a folder without a trailing slash redirect, and paths outside the base are 404', async () => {
  const base = await get('/archivekit');
  assert.equal(base.status, 301);
  assert.equal(base.headers.location, '/archivekit/');
  const folder = await get('/archivekit/apps/a');
  assert.equal(folder.status, 301);
  assert.equal(folder.headers.location, '/archivekit/apps/a/');
  assert.equal((await get('/')).status, 404);
  assert.equal((await get('/apps/a/')).status, 404);
  assert.equal((await get('/archivekit/missing.js')).status, 404);
});

test('serve: a path that climbs out of the root is refused', async () => {
  for (const p of ['/archivekit/../secret.txt', '/archivekit/%2e%2e/secret.txt', '/archivekit/..%2fsecret.txt', '/archivekit/..%5csecret.txt', '/archivekit/%00']) {
    const res = await get(p);
    assert.ok(res.status === 400 || res.status === 404, `${p} gave ${res.status}`);
    assert.ok(!res.body.includes('outside the root'), p);
  }
});

test('serve: HEAD has no body, other methods are refused', async () => {
  const head = await get('/archivekit/', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  assert.equal((await get('/archivekit/', 'POST')).status, 405);
});

test('serve: normalizeBase accepts the usual spellings', () => {
  for (const spelling of ['archivekit', '/archivekit', '/archivekit/', 'archivekit/']) {
    assert.equal(normalizeBase(spelling), '/archivekit');
  }
  assert.equal(normalizeBase(''), '');
  assert.equal(normalizeBase('/'), '');
  assert.equal(normalizeBase(undefined), '');
});
