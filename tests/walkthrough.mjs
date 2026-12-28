// First-launch walkthrough and the Rate HomeLab Power link in Settings.
import {chromium} from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml'};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (url.pathname === '/') file = path.join(root, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'content-type': types[path.extname(file)] || 'application/octet-stream'});
    res.end(data);
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok' : 'not ok'} ${msg}`); if (!ok) failures++; };
const browser = await chromium.launch({channel: 'chrome', headless: true});
const isOpen = page => page.evaluate(() => !!document.getElementById('walkthrough')?.open);
try {
  const ctx = await browser.newContext({viewport: {width: 360, height: 740}});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/index.html?walkthrough=1`);
  await page.waitForTimeout(500);
  check(await isOpen(page), 'walkthrough opens on first launch');
  check((await page.evaluate(() => document.activeElement.id)) === 'walkNext', 'focus starts on Next');
  check((await page.locator('#walkthrough').getAttribute('aria-labelledby')) === 'walkTitle', 'dialog is labelled by its title');
  const titles = [];
  for (let i = 0; i < 4; i++) {
    titles.push(await page.locator('#walkTitle').innerText());
    check((await page.locator('#walkCount').innerText()) === `Step ${i + 1} of 4`, `step ${i + 1} counter`);
    if (i < 3) await page.locator('#walkNext').click();
  }
  check(titles.join(' | ') === 'Welcome to HomeLab Power | Add your gear | See what it costs | Plan, save, and size a UPS', 'four steps in order: ' + titles.join(' | '));
  await page.locator('#walkBack').click();
  check((await page.locator('#walkCount').innerText()) === 'Step 3 of 4', 'Back returns to the previous step');
  await page.keyboard.press('ArrowRight');
  check((await page.locator('#walkCount').innerText()) === 'Step 4 of 4', 'arrow keys move between steps');
  check((await page.locator('#walkNext').innerText()) === 'Get started', 'last step offers Get started');
  await page.locator('#walkNext').click();
  await page.waitForTimeout(300);
  check(!(await isOpen(page)), 'Get started closes the walkthrough');
  check((await page.evaluate(() => localStorage.getItem('homelab-power-walkthrough-seen'))) === '1', 'seen flag is stored on the device');
  await page.reload();
  await page.waitForTimeout(500);
  check(!(await isOpen(page)), 'walkthrough stays closed on the next launch');

  await page.goto(`${base}/settings.html`);
  const about = await page.locator('section[aria-labelledby="aboutTitle"]').innerText();
  check(about.includes('Show the walkthrough again') && about.includes('Rate HomeLab Power'), 'Settings About has both new items');
  check(!/Support|GitHub/i.test(about), 'Settings About still has no Support or GitHub link');
  check(about.includes('Privacy policy') && about.includes('Terms') && about.includes('Version'), 'Version, Privacy, and Terms stay');
  const rate = page.locator('#rateApp');
  check((await rate.getAttribute('href')) === 'https://play.google.com/store/apps/details?id=io.github.heemsec.homelabpower', 'Rate links to the Play listing');
  check((await rate.getAttribute('target')) === '_blank', 'Rate opens in a new tab on the web');
  const popup = ctx.waitForEvent('page', {timeout: 10000}).catch(() => null);
  await ctx.route('https://play.google.com/**', route => route.fulfill({status: 200, body: 'ok'}));
  await rate.click();
  const opened = await popup;
  check(!!opened && opened.url().startsWith('https://play.google.com/store/apps/details?id=io.github.heemsec.homelabpower'), 'clicking Rate opens the Play listing: ' + (opened && opened.url()));
  if (opened) await opened.close();

  await page.locator('#replayWalkthrough').click();
  await page.waitForTimeout(300);
  check(await isOpen(page), 'Settings reopens the walkthrough');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check(!(await isOpen(page)), 'Escape closes the walkthrough');
  check((await page.evaluate(() => document.activeElement.id)) === 'replayWalkthrough', 'focus returns to the Settings button');

  // Skip on a fresh device.
  const fresh = await browser.newContext({viewport: {width: 800, height: 1280}});
  const tablet = await fresh.newPage();
  await tablet.goto(`${base}/index.html?walkthrough=1`);
  await tablet.waitForTimeout(500);
  check(await isOpen(tablet), 'walkthrough opens on a tablet-sized fresh device');
  await tablet.locator('#walkSkip').click();
  await tablet.waitForTimeout(300);
  check(!(await isOpen(tablet)) && (await tablet.evaluate(() => localStorage.getItem('homelab-power-walkthrough-seen'))) === '1', 'Skip closes it and remembers');
  check(errors.length === 0, 'no page errors: ' + errors.join('; '));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `walkthrough FAILED (${failures})` : 'walkthrough passed');
process.exit(failures ? 1 : 0);
