'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const dest = path.join(root, 'www');
fs.mkdirSync(dest, {recursive: true});
const files = [
  'index.html', 'privacy.html', 'terms.html', 'planner.html', 'settings.html',
  'styles.css', 'ui.css', 'makeover.css', 'template.css', 'math.js', 'share.js', 'regions.js', 'csv.js',
  'theme.js', 'version.js', 'brand.js', 'crash.js', 'crash-config.js', 'app.js', 'entitlement.js', 'pro-core.js', 'pro.js',
  'planner.js', 'settings.js', 'walkthrough.js', 'subtabs.js', 'billing-ui.js', 'pwa.js', 'sw.js', 'manifest.webmanifest'
];
for (const file of files) fs.copyFileSync(path.join(root, file), path.join(dest, file));
// Crash reports: the DSN comes from the build environment and is never committed.
// With HOMELAB_CRASH_DSN unset or invalid, www/crash-config.js keeps the empty value and the reporter does nothing.
// Order: the HOMELAB_CRASH_DSN environment variable, then keys/sentry.properties (untracked, `sentryDsn=...`).
function localDsn() {
  try {
    const line = fs.readFileSync(path.join(root, 'keys', 'sentry.properties'), 'utf8').split(/\r?\n/).find(l => l.startsWith('sentryDsn='));
    return line ? line.slice('sentryDsn='.length).trim() : '';
  } catch { return ''; }
}
const crashDsn = (process.env.HOMELAB_CRASH_DSN || localDsn()).trim();
if (crashDsn && !/^https:\/\/[^@\s]+@[^/\s]+\/(?:[^/\s]+\/)*\d+$/.test(crashDsn)) {
  console.warn('HOMELAB_CRASH_DSN is not a valid https DSN, so crash reports stay off in this build.');
} else if (crashDsn) {
  fs.writeFileSync(path.join(dest, 'crash-config.js'), 'window.HOMELAB_CRASH_DSN = ' + JSON.stringify(crashDsn) + ';\n');
}
fs.cpSync(path.join(root, 'icons'), path.join(dest, 'icons'), {recursive: true});
fs.cpSync(path.join(root, 'data'), path.join(dest, 'data'), {recursive: true});

let bundled = false;
try {
  require('esbuild').buildSync({
    entryPoints: [path.join(root, 'native-bridge.mjs')],
    bundle: true,
    format: 'iife',
    outfile: path.join(dest, 'native-bridge.js'),
    minify: true
  });
  bundled = true;
} catch (error) {
  console.warn('native-bridge.js was not bundled (' + error.message + '). The Android app needs esbuild and the Capacitor packages before a device build.');
}

const billingTag = '<script defer src="billing-ui.js"></script>';
for (const file of ['index.html', 'planner.html', 'settings.html']) {
  let html = fs.readFileSync(path.join(dest, file), 'utf8');
  if (bundled && !html.includes('native-bridge.js')) html = html.replace('<head>', '<head><script src="native-bridge.js"></script>');
  if (!html.includes('billing-ui.js')) {
    if (html.includes('</body>')) html = html.replace('</body>', billingTag + '</body>');
    else throw Error(file + ' has no </body>; update sync-web.js');
  }
  fs.writeFileSync(path.join(dest, file), html);
}
console.log('Copied app assets to www. Purchase UI is injected only into that copy.');
