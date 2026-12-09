/* Opt-in crash reports, Sentry-compatible, off by default.
 *
 * Nothing is captured, queued, or sent until the user turns on "Send crash reports"
 * in Settings AND the build has a DSN (window.HOMELAB_CRASH_DSN, from crash-config.js).
 * No DSN means this module does nothing at all. There is no SDK, no breadcrumbs,
 * no session replay and no tracing: one error event per crash, built here.
 *
 * What leaves the device: an error message, a stack trace (file name, line, column,
 * function name), the app version, and the platform ("web" or "android").
 * Not sent: lab data, device names, settings, URLs or hashes, user ids, cookies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HomelabCrash = api.create({win: root});
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FLAG = 'homelab-power-crash-reports';
  const MAX_MESSAGE = 300;
  const MAX_FRAMES = 40;

  /* https://PUBLICKEY@host/PROJECT  ->  envelope endpoint, or null if it isn't a valid DSN. */
  function parseDsn(dsn) {
    if (typeof dsn !== 'string' || !dsn.trim()) return null;
    let u;
    try { u = new URL(dsn.trim()); } catch { return null; }
    if (u.protocol !== 'https:' || !u.username) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    const project = parts.pop();
    if (!project || !/^\d+$/.test(project)) return null;
    const prefix = parts.length ? '/' + parts.join('/') : '';
    return {
      key: u.username,
      url: u.origin + prefix + '/api/' + project + '/envelope/?sentry_version=7&sentry_key=' + encodeURIComponent(u.username)
    };
  }

  /* Remove anything that could carry lab data or a link: URLs, hashes, emails, quoted strings. */
  function cleanText(text) {
    return String(text == null ? '' : text)
      .replace(/https?:\/\/\S+/gi, '[url]')
      .replace(/#[pq]?=?[A-Za-z0-9_\-+/=%.]{12,}/g, '#[hash]')
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
      .replace(/"[^"]{1,200}"|'[^']{1,200}'/g, "'[text]'")
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_MESSAGE);
  }
  function baseName(file) {
    const clean = String(file || '').split(/[?#]/)[0];
    return clean.slice(clean.lastIndexOf('/') + 1) || '<unknown>';
  }
  function parseStack(stack) {
    const frames = [];
    for (const line of String(stack || '').split('\n')) {
      const m = line.match(/^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/) || line.match(/^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/);
      if (!m) continue;
      frames.push({function: (m[1] || '<anonymous>').replace(/[^\w$.<>\s]/g, '').slice(0, 80), filename: baseName(m[2]), lineno: Number(m[3]), colno: Number(m[4])});
    }
    return frames.slice(0, MAX_FRAMES).reverse();   /* Sentry wants the oldest frame first. */
  }
  function uuid(rand) {
    let s = '';
    for (let i = 0; i < 32; i++) s += Math.floor(rand() * 16).toString(16);
    return s;
  }

  /* Build the one event we ever send. Only the allow-listed fields below exist on it. */
  function buildEvent(error, ctx) {
    const err = error && typeof error === 'object' ? error : {message: error};
    const type = cleanText(err.name || 'Error').slice(0, 60) || 'Error';
    const exception = {type, value: cleanText(err.message || err.reason || String(error))};
    const frames = parseStack(err.stack);
    if (frames.length) exception.stacktrace = {frames};
    return {
      event_id: uuid(ctx.rand || Math.random),
      timestamp: Math.floor((ctx.now ? ctx.now() : Date.now()) / 1000),
      platform: 'javascript',
      level: 'error',
      release: 'homelab-power@' + ctx.version,
      tags: {app_version: String(ctx.version), platform: ctx.platform},
      exception: {values: [exception]}
    };
  }

  /* beforeSend: rebuild the event from an allow-list, so nothing extra can ride along. */
  function beforeSend(event) {
    if (!event || !event.exception || !event.exception.values) return null;
    const tags = event.tags || {};
    const values = event.exception.values.map(v => {
      const out = {type: cleanText(v.type).slice(0, 60), value: cleanText(v.value)};
      if (v.stacktrace && Array.isArray(v.stacktrace.frames)) {
        out.stacktrace = {frames: v.stacktrace.frames.slice(0, MAX_FRAMES).map(f => ({
          function: String(f.function || '<anonymous>').replace(/[^\w$.<>\s]/g, '').slice(0, 80),
          filename: baseName(f.filename),
          lineno: Number(f.lineno) || 0,
          colno: Number(f.colno) || 0
        }))};
      }
      return out;
    });
    return {
      event_id: event.event_id,
      timestamp: event.timestamp,
      platform: 'javascript',
      level: 'error',
      release: String(event.release || ''),
      tags: {app_version: String(tags.app_version || ''), platform: tags.platform === 'android' ? 'android' : 'web'},
      exception: {values}
    };
  }

  function envelope(event, dsn, nowIso) {
    return JSON.stringify({event_id: event.event_id, sent_at: nowIso, dsn}) + '\n' + JSON.stringify({type: 'event'}) + '\n' + JSON.stringify(event);
  }

  function create(env) {
    const win = env.win || {};
    const dsnString = env.dsn !== undefined ? env.dsn : win.HOMELAB_CRASH_DSN;
    const target = parseDsn(dsnString);
    const doFetch = env.fetch || (win.fetch ? win.fetch.bind(win) : null);
    const storage = env.storage || (() => { try { return win.localStorage; } catch { return null; } })();
    let installed = false;
    const sent = [];

    function platform() {
      const cap = win.Capacitor;
      const native = win.NativeBilling || (cap && cap.isNativePlatform && cap.isNativePlatform());
      return native ? 'android' : 'web';
    }
    function configured() { return !!target; }
    function enabled() {
      if (!target) return false;
      try { return !!storage && storage.getItem(FLAG) === 'true'; } catch { return false; }
    }
    function report(error) {
      if (!enabled() || !doFetch) return false;           /* checked again at send time */
      const event = beforeSend(buildEvent(error, {version: env.version || win.HOMELAB_VERSION || 'unknown', platform: env.platform || platform(), rand: env.rand, now: env.now}));
      if (!event) return false;
      const body = envelope(event, dsnString.trim(), new Date(env.now ? env.now() : Date.now()).toISOString());
      sent.push(event.event_id);
      try {
        const p = doFetch(target.url, {method: 'POST', body, mode: 'no-cors', credentials: 'omit', keepalive: true, referrerPolicy: 'no-referrer', headers: {'Content-Type': 'text/plain;charset=UTF-8'}});
        if (p && p.catch) p.catch(() => {});
      } catch {}
      return true;
    }
    function onError(e) { report(e && e.error ? e.error : {name: 'Error', message: e && e.message, stack: ''}); }
    function onRejection(e) { const r = e && e.reason; report(r && typeof r === 'object' ? r : {name: 'UnhandledRejection', message: String(r), stack: ''}); }
    function install() {
      if (installed || !enabled() || !win.addEventListener) return false;
      win.addEventListener('error', onError);
      win.addEventListener('unhandledrejection', onRejection);
      installed = true;
      return true;
    }
    function uninstall() {
      if (!installed) return;
      win.removeEventListener('error', onError);
      win.removeEventListener('unhandledrejection', onRejection);
      installed = false;
    }
    function setEnabled(on) {
      try { if (storage) { if (on && target) storage.setItem(FLAG, 'true'); else storage.removeItem(FLAG); } } catch {}
      if (on && target) install(); else uninstall();
      return enabled();
    }
    /* Settings toggle. Off unless the user has switched it on. */
    function wireToggle() {
      const doc = win.document;
      const box = doc && doc.getElementById && doc.getElementById('crashReports');
      if (!box) return;
      box.checked = enabled();
      const note = doc.getElementById('crashNote');
      if (note && !configured()) note.textContent += ' This build has no crash-report destination, so nothing is sent either way.';
      box.addEventListener('change', () => { box.checked = setEnabled(box.checked); });
    }
    if (win.document) {
      const start = () => { install(); wireToggle(); };
      if (win.document.readyState === 'loading') win.document.addEventListener('DOMContentLoaded', start);
      else start();
    }
    return {configured, enabled, setEnabled, report, install, uninstall, sent, FLAG};
  }

  return {create, parseDsn, buildEvent, beforeSend, cleanText, parseStack, envelope, FLAG};
});
