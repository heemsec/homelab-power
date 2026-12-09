import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = 8893;
const base = `http://127.0.0.1:${port}`;
const server = spawn('python3', ['-m', 'http.server', String(port)], { cwd: root, stdio: 'ignore' });
await once(server, 'spawn');
await new Promise(r => setTimeout(r, 250));
const failures = [];
const check = (cond, message) => { if (cond) console.log('ok', message); else { console.error('FAIL', message); failures.push(message); } };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  // About, Terms, support email
  let ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let page = await ctx.newPage();
  await page.goto(`${base}/settings.html`, { waitUntil: 'domcontentloaded' });
  check(await page.locator('#aboutTitle').locator('..').locator('a[href^="mailto:"]').count() === 0, 'About has no support email');
  check(await page.locator('#aboutTitle').locator('..').locator('a[href*="github.com"]').count() === 0, 'About has no GitHub link');
  check(await page.locator('#aboutTitle').locator('..').locator('a[href="privacy.html"]').count() === 1, 'About keeps the privacy link');
  check(await page.locator('#crashReports').count() === 1, 'Settings keeps the crash-report toggle');
  check(await page.locator('#aboutTitle').locator('..').locator('a[href="terms.html"]').count() === 1, 'About links Terms');
  await page.goto(`${base}/index.html`, { waitUntil: 'domcontentloaded' });
  check(await page.locator('footer').count() === 1, 'home page has one footer');
  check((await page.locator('footer').innerText()).trim() === 'No ads. No tracking. Everything stays on this device.', 'footer is exactly one line');
  check(await page.locator('footer a').count() === 0, 'footer has no links');
  const homeText = await page.locator('body').innerText();
  for (const gone of ['Built for homelabbers', 'A year here is 365 days', 'A share link includes device names', 'really costs to run']) check(!homeText.includes(gone), `home page: no "${gone}"`);
  check((await page.locator('.home-tag').innerText()) === 'Track what your gear costs to run.', 'header line comes from brand.js');
  await page.goto(`${base}/terms.html`, { waitUntil: 'domcontentloaded' });
  check((await page.locator('h1').innerText()) === 'Terms of use', 'terms page loads');
  await page.goto(`${base}/privacy.html`, { waitUntil: 'domcontentloaded' });
  const privacy = await page.locator('main').innerText();
  check(privacy.includes('heems.sec@gmail.com') && privacy.includes('GitHub issues'), 'privacy has the email and keeps GitHub issues');
  check(privacy.includes('Send crash reports') && privacy.includes('Sentry'), 'privacy explains crash reports and names Sentry');
  // No preview or test copy on the web build
  for (const f of ['index.html', 'planner.html', 'settings.html']) {
    await page.goto(`${base}/${f}`, { waitUntil: 'domcontentloaded' });
    const text = (await page.locator('body').innerText()).toLowerCase();
    for (const bad of ["try pro features", "aren't for sale", 'test preview', 'preview pro', "isn't for sale"]) check(!text.includes(bad), `${f}: no "${bad}"`);
    check(!(await page.locator('#previewPro').isVisible().catch(() => false)), `${f}: preview toggle not shown`);
  }
  await ctx.close();

  // Crash reports: off by default, no DSN means nothing at all
  ctx = await browser.newContext();
  page = await ctx.newPage();
  const sentNoDsn = [];
  page.on('request', r => { if (r.url().includes('example.invalid')) sentNoDsn.push(r.url()); });
  await page.goto(`${base}/settings.html`, { waitUntil: 'domcontentloaded' });
  check(await page.locator('#crashReports').isChecked() === false, 'crash toggle starts off');
  check((await page.locator('#crashNote').innerText()).includes('no crash-report destination'), 'no DSN: toggle says nothing is sent');
  await page.click('#crashReports');
  check(await page.evaluate(() => localStorage.getItem('homelab-power-crash-reports')) === null, 'no DSN: turning it on stores nothing');
  await ctx.close();

  // With a (fake) DSN in the build config
  ctx = await browser.newContext({ serviceWorkers: 'block' });
  page = await ctx.newPage();
  const sent = [];
  await page.route('**/crash-config.js', route => route.fulfill({ contentType: 'text/javascript', body: "window.HOMELAB_CRASH_DSN = 'https://abc123@o1.ingest.example.invalid/42';" }));
  await page.route('https://o1.ingest.example.invalid/**', route => { sent.push(route.request()); route.fulfill({ status: 200, body: '{}' }); });
  await page.goto(`${base}/settings.html`, { waitUntil: 'domcontentloaded' });
  const boom = msg => page.evaluate(m => { setTimeout(() => { throw new Error(m); }, 0); }, msg);
  await boom('off: "Dell R730" lab error'); await page.waitForTimeout(400);
  check(sent.length === 0, 'DSN set, toggle off: nothing sent');
  await page.click('#crashReports');
  check(await page.evaluate(() => localStorage.getItem('homelab-power-crash-reports')) === 'true', 'toggle on is remembered');
  await boom('on: lab "Dell R730" at https://x.test/#p=abcdefghijklmnop failed'); await page.waitForTimeout(600);
  check(sent.length === 1, 'toggle on: one report sent');
  const body = sent[0] ? sent[0].postData() : '';
  const event = body ? JSON.parse(body.split('\n')[2]) : {};
  check(JSON.stringify(Object.keys(event).sort()) === JSON.stringify(['event_id', 'exception', 'level', 'platform', 'release', 'tags', 'timestamp']), 'report has only the allowed fields');
  check(event.tags && event.tags.platform === 'web' && event.tags.app_version === '1.6.1', 'report carries version and platform');
  check(!body.includes('Dell') && !body.includes('abcdefghijklmnop') && !body.includes('x.test'), 'report carries no lab text or link');
  await page.reload({ waitUntil: 'load' });
  check(await page.locator('#crashReports').isChecked(), 'toggle stays on after reload');
  await page.click('#crashReports');
  await boom('after off'); await page.waitForTimeout(400);
  check(sent.length === 1, 'toggle off again: nothing more is sent');
  await ctx.close();
} finally {
  await browser.close();
  server.kill();
}
if (failures.length) { console.error(`${failures.length} failed`); process.exit(1); }
console.log('release polish passed');
