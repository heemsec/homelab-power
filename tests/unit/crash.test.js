'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crash = require('../../crash.js');

const DSN = 'https://publickey@o123.ingest.sentry.io/456';
function env(extra = {}) {
  const store = new Map();
  const listeners = {};
  const calls = [];
  const win = {
    HOMELAB_VERSION: '1.6.1',
    addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); },
    removeEventListener: (n, f) => { listeners[n] = (listeners[n] || []).filter(x => x !== f); }
  };
  const storage = {getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
  const fetch = (url, opts) => { calls.push({url, opts}); return Promise.resolve({}); };
  return {win, storage, fetch, listeners, calls, store, ...extra};
}

test('parseDsn builds the envelope url and rejects junk', () => {
  assert.equal(crash.parseDsn(DSN).url, 'https://o123.ingest.sentry.io/api/456/envelope/?sentry_version=7&sentry_key=publickey');
  for (const bad of ['', '   ', undefined, null, 'http://k@h/1', 'https://h/1', 'https://k@h/abc', 'not a url']) assert.equal(crash.parseDsn(bad), null, String(bad));
});

test('with no DSN nothing is installed, stored or sent, even if the flag is set', () => {
  const e = env();
  e.store.set(crash.FLAG, 'true');
  const c = crash.create({win: e.win, dsn: '', storage: e.storage, fetch: e.fetch});
  assert.equal(c.configured(), false);
  assert.equal(c.enabled(), false);
  assert.equal(c.install(), false);
  assert.equal(c.setEnabled(true), false);
  assert.equal(c.report(new Error('boom')), false);
  assert.equal(e.calls.length, 0);
  assert.equal(Object.keys(e.listeners).length, 0);
  assert.equal(e.store.has(crash.FLAG), false);
});

test('off by default: no listeners, report() sends nothing', () => {
  const e = env();
  const c = crash.create({win: e.win, dsn: DSN, storage: e.storage, fetch: e.fetch});
  assert.equal(c.enabled(), false);
  assert.equal(c.install(), false);
  assert.equal(Object.keys(e.listeners).length, 0);
  assert.equal(c.report(new Error('boom')), false);
  assert.equal(e.calls.length, 0);
});

test('turning it on installs listeners; turning it off removes them and stops sending', () => {
  const e = env();
  const c = crash.create({win: e.win, dsn: DSN, storage: e.storage, fetch: e.fetch});
  assert.equal(c.setEnabled(true), true);
  assert.equal(e.listeners.error.length, 1);
  assert.equal(e.listeners.unhandledrejection.length, 1);
  e.listeners.error[0]({error: new TypeError('x is not a function')});
  assert.equal(e.calls.length, 1);
  assert.equal(c.setEnabled(false), false);
  assert.equal(e.listeners.error.length, 0);
  assert.equal(c.report(new Error('after off')), false);
  assert.equal(e.calls.length, 1);
});

test('the payload holds only message, stack, version and platform, with lab data and links scrubbed', () => {
  const e = env();
  const c = crash.create({win: e.win, dsn: DSN, storage: e.storage, fetch: e.fetch, platform: 'android', now: () => 1_700_000_000_000, rand: () => 0.5});
  c.setEnabled(true);
  const err = new Error('Cannot read "Dell R730 rack" at https://heemsec.github.io/homelab-power/index.html#p=eyJkZXZpY2VzIjpbXX0abcdef and mail me@example.com');
  err.stack = [
    'Error: x',
    '    at renderTotals (https://heemsec.github.io/homelab-power/app.js?lab=Dell+R730#p=abcdefghijklmnop:120:15)',
    '    at https://heemsec.github.io/homelab-power/app.js:300:2'
  ].join('\n');
  assert.equal(c.report(err), true);
  const [head, item, body] = e.calls[0].opts.body.split('\n');
  assert.deepEqual(Object.keys(JSON.parse(head)).sort(), ['dsn', 'event_id', 'sent_at']);
  assert.deepEqual(JSON.parse(item), {type: 'event'});
  const ev = JSON.parse(body);
  assert.deepEqual(Object.keys(ev).sort(), ['event_id', 'exception', 'level', 'platform', 'release', 'tags', 'timestamp']);
  assert.deepEqual(ev.tags, {app_version: '1.6.1', platform: 'android'});
  assert.equal(ev.release, 'homelab-power@1.6.1');
  const text = JSON.stringify(ev);
  for (const leak of ['Dell', 'R730', 'eyJkZXZpY2Vz', 'me@example.com', 'heemsec.github.io', 'lab=', 'abcdefghijklmnop']) assert.equal(text.includes(leak), false, leak);
  const frames = ev.exception.values[0].stacktrace.frames;
  assert.equal(frames.length, 2);
  assert.equal(frames[1].filename, 'app.js');
  assert.equal(frames[1].lineno, 120);
  assert.equal(e.calls[0].opts.credentials, 'omit');
  assert.equal(e.calls[0].url, 'https://o123.ingest.sentry.io/api/456/envelope/?sentry_version=7&sentry_key=publickey');
});

test('beforeSend rebuilds from an allow-list, so extra fields cannot ride along', () => {
  const dirty = {
    event_id: 'a'.repeat(32), timestamp: 1, platform: 'javascript', level: 'error', release: 'homelab-power@1.6.1',
    user: {ip_address: '1.2.3.4', id: 'x'}, request: {url: 'https://x/#p=secret'}, breadcrumbs: [{message: 'click'}], extra: {lab: 'Dell'}, contexts: {device: {name: 'phone'}},
    tags: {app_version: '1.6.1', platform: 'web', lab: 'Dell'},
    exception: {values: [{type: 'Error', value: 'oops', mechanism: {data: 'x'}, stacktrace: {frames: [{filename: 'https://x/a.js?q=1#h', lineno: 1, colno: 2, function: 'f', vars: {a: 1}}]}}]}
  };
  const clean = crash.beforeSend(dirty);
  const text = JSON.stringify(clean);
  for (const leak of ['user', 'request', 'breadcrumbs', 'extra', 'contexts', 'Dell', 'secret', 'vars', 'mechanism', '1.2.3.4']) assert.equal(text.includes(leak), false, leak);
  assert.equal(clean.exception.values[0].stacktrace.frames[0].filename, 'a.js');
  assert.equal(crash.beforeSend(null), null);
});

test('the module has no breadcrumb, replay or tracing hooks', () => {
  const src = require('node:fs').readFileSync(require.resolve('../../crash.js'), 'utf8');
  for (const word of ['Sentry.init', 'replaysSessionSampleRate', 'tracesSampleRate', 'addBreadcrumb', 'XMLHttpRequest']) assert.equal(src.includes(word), false, word);
});

test('the committed config carries no DSN', () => {
  const src = require('node:fs').readFileSync(require.resolve('../../crash-config.js'), 'utf8');
  assert.match(src, /HOMELAB_CRASH_DSN = '';/);
});
