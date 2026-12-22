'use strict';
// First-launch walkthrough. Shown once on the calculator page, remembered on this device,
// and reopened any time from Settings > About.
(() => {
  const KEY = 'homelab-power-walkthrough-seen';
  const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" aria-hidden="true" focusable="false"><svg x="0" y="0" width="108" height="108" viewBox="22 22 64 64"><defs><radialGradient id="walkTile" cx="36%" cy="28%" r="78%"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#7EC8F2"/></radialGradient></defs><rect width="108" height="108" fill="url(#walkTile)"/><g transform="translate(54 54) scale(0.872) translate(-54 -54)"><g transform="translate(1.5 0)"><path fill="#0B1628" fill-rule="evenodd" d="M30.5 25h12V83h-12ZM33.75 30.5h5.5v5.5h-5.5ZM33.75 72h5.5v5.5h-5.5ZM58 25H72L60 48H72.5L49.5 83L54.5 57H44.5Z"/></g></g></svg></svg>';
  const STEPS = [
    {
      title: 'Welcome to HomeLab Power',
      body: 'Add the gear in your lab, and HomeLab Power works out what it costs to run. It only takes a minute, and your numbers stay on this device.',
      points: []
    },
    {
      title: 'Add your gear',
      body: 'Pick a part from the list, or type in your own.',
      points: [
        'Set the watts for each device, or measure it at the wall and enter that.',
        'Say how many hours a day it runs and how many you have.',
        'Set your electricity rate in Settings so the costs match your bill.'
      ]
    },
    {
      title: 'See what it costs',
      body: 'The totals at the top show the cost per day, per month, and per year, along with the watts and kWh your lab uses.',
      points: ['Switch between the list and card views, and share or export the results when you need them.']
    },
    {
      title: 'Plan, save, and size a UPS',
      body: 'The Planner tab is for trying ideas before you buy anything.',
      points: [
        'Save builds and compare two of them side by side.',
        'See how much a change, like turning a device off overnight, would save.',
        'Estimate how long a UPS would keep your lab running.'
      ]
    }
  ];

  function seen() {
    try { return localStorage.getItem(KEY) === '1'; } catch { return true; }
  }
  function markSeen() {
    try { localStorage.setItem(KEY, '1'); } catch {}
  }

  const css = `
dialog.walkthrough{width:min(460px,calc(100vw - 24px));max-height:calc(100dvh - 24px);padding:0;border-radius:20px}
dialog.walkthrough .walk-body{display:flex;flex-direction:column;gap:14px;padding:20px 20px 18px;max-height:calc(100dvh - 26px);overflow:auto;box-sizing:border-box}
.walk-top{display:flex;align-items:center;justify-content:space-between;gap:12px}
.walk-brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:0.95rem}
.walk-brand svg{width:36px;height:36px;border-radius:9px;display:block}
.walk-skip{min-height:44px;padding:6px 12px;font-size:0.9rem}
.walk-step{display:flex;flex-direction:column;gap:10px}
.walk-count{margin:0;color:var(--muted);font-size:0.8125rem;font-weight:600;letter-spacing:0.02em}
.walk-step h2{margin:0;font-size:1.35rem;line-height:1.25}
.walk-step p{margin:0;line-height:1.5}
.walk-step ul{margin:0;padding-left:1.2rem;display:flex;flex-direction:column;gap:6px;line-height:1.45}
.walk-dots{display:flex;justify-content:center;gap:8px;margin:2px 0 0}
.walk-dots span{width:8px;height:8px;border-radius:50%;background:var(--line);opacity:.6}
.walk-dots span[aria-current="step"]{background:var(--accent);opacity:1;width:22px;border-radius:4px}
.walk-actions{display:flex;gap:10px;justify-content:flex-end}
.walk-actions button{flex:1 1 0;min-width:0}
.walk-live{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (max-height:520px){dialog.walkthrough .walk-body{gap:10px;padding:14px 16px}  .walk-step h2{font-size:1.15rem}}
@media (min-width:900px){dialog.walkthrough{width:min(520px,calc(100vw - 48px))}}
`;

  let dialog = null;
  let index = 0;
  let opener = null;

  function build() {
    if (dialog) return dialog;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    dialog = document.createElement('dialog');
    dialog.className = 'walkthrough';
    dialog.id = 'walkthrough';
    dialog.setAttribute('aria-labelledby', 'walkTitle');
    dialog.setAttribute('aria-describedby', 'walkBody');
    dialog.innerHTML = `<div class="walk-body">
<div class="walk-top"><span class="walk-brand">${LOGO}<span>HomeLab Power</span></span><button type="button" class="quiet walk-skip" id="walkSkip">Skip</button></div>
<div class="walk-step" id="walkStep">
<p class="walk-count" id="walkCount"></p>
<h2 id="walkTitle"></h2>
<div id="walkBody"></div>
</div>
<div class="walk-dots" id="walkDots" aria-hidden="true"></div>
<div class="walk-actions"><button type="button" class="secondary" id="walkBack">Back</button><button type="button" id="walkNext">Next</button></div>
<p class="walk-live" id="walkLive" aria-live="polite"></p>
</div>`;
    document.body.appendChild(dialog);
    dialog.querySelector('#walkSkip').addEventListener('click', () => dialog.close());
    dialog.querySelector('#walkBack').addEventListener('click', () => go(index - 1));
    dialog.querySelector('#walkNext').addEventListener('click', () => {
      if (index >= STEPS.length - 1) dialog.close();
      else go(index + 1);
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'ArrowRight' && index < STEPS.length - 1) { event.preventDefault(); go(index + 1); }
      if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); go(index - 1); }
    });
    dialog.addEventListener('close', () => {
      markSeen();
      const target = opener && document.contains(opener) ? opener : null;
      opener = null;
      if (target) target.focus();
    });
    return dialog;
  }

  function go(next, announce) {
    index = Math.max(0, Math.min(STEPS.length - 1, next));
    const step = STEPS[index];
    const last = index === STEPS.length - 1;
    dialog.querySelector('#walkCount').textContent = `Step ${index + 1} of ${STEPS.length}`;
    dialog.querySelector('#walkTitle').textContent = step.title;
    const body = dialog.querySelector('#walkBody');
    body.textContent = '';
    const p = document.createElement('p');
    p.textContent = step.body;
    body.appendChild(p);
    if (step.points.length) {
      const ul = document.createElement('ul');
      for (const point of step.points) {
        const li = document.createElement('li');
        li.textContent = point;
        ul.appendChild(li);
      }
      body.appendChild(ul);
    }
    const dots = dialog.querySelector('#walkDots');
    dots.textContent = '';
    STEPS.forEach((_, i) => {
      const dot = document.createElement('span');
      if (i === index) dot.setAttribute('aria-current', 'step');
      dots.appendChild(dot);
    });
    const back = dialog.querySelector('#walkBack');
    back.hidden = index === 0;
    dialog.querySelector('#walkNext').textContent = last ? 'Get started' : 'Next';
    dialog.querySelector('#walkSkip').hidden = last;
    if (announce !== false) {
      dialog.querySelector('#walkLive').textContent = `Step ${index + 1} of ${STEPS.length}: ${step.title}`;
    }
    dialog.querySelector('.walk-body').scrollTop = 0;
  }

  function open(from) {
    build();
    if (dialog.open) return;
    opener = from || null;
    go(0, false);
    dialog.showModal();
    dialog.querySelector('#walkNext').focus({preventScroll: true});
  }

  window.HomelabWalkthrough = {open, seen, key: KEY};

  const replay = document.getElementById('replayWalkthrough');
  if (replay) replay.addEventListener('click', () => open(replay));

  // First launch: only on the calculator page, and not over a shared or linked lab.
  const isHome = !!document.querySelector('header.home-banner');
  if (!isHome || seen()) return;
  // A lab opened from a Homelab Notebook link gets its own sheet first; the walkthrough waits for the next plain visit.
  const banner = document.getElementById('notebookBanner');
  if (banner && !banner.hidden) return;
  // Automated browser tests drive the app from a fresh profile; they open the walkthrough on purpose instead.
  if (navigator.webdriver && !new URLSearchParams(location.search).has('walkthrough')) { return; }
  const start = () => {
    if (document.querySelector('dialog[open]')) return;
    open(null);
  };
  if (document.readyState === 'complete') setTimeout(start, 0);
  else window.addEventListener('load', () => setTimeout(start, 0), {once: true});
})();
