/* Applies color and light/dark before the stylesheet paints.
   Palette choice is remembered even when a Pro theme can't be shown. */
(() => {
  'use strict';
  const PALETTE_KEY = 'homelab-power-palette';
  const THEME_KEY = 'homelab-power-theme';
  const DEFAULT_PALETTE = 'graphite';
  /* Flip this list when Nick changes which color themes are free. */
  const FREE_THEMES = ['graphite', 'night-rack', 'classic'];
  const THEMES = ['graphite', 'rack-green', 'amber-console', 'gnome', 'kde', 'night-rack', 'classic'];
  const MIGRATE = {homelab: 'night-rack', cyber: 'rack-green', nordic: 'kde', amber: 'amber-console'};
  const BAR = {
    'graphite': {dark: '#16171A', light: '#FFFFFF'},
    'rack-green': {dark: '#0E1A14', light: '#0E1A14'},
    'amber-console': {dark: '#1A1816', light: '#1A1816'},
    'gnome': {dark: '#303030', light: '#EBEBEB'},
    'kde': {dark: '#292C30', light: '#DEE0E2'},
    'night-rack': {dark: '#0E1C31', light: '#0E1C31'},
    'classic': {dark: '#0B1628', light: '#0B1628'}
  };
  const media = matchMedia('(prefers-color-scheme: light)');
  let mode;
  let palette = DEFAULT_PALETTE;
  function migrate(id) {
    if (THEMES.includes(id)) return id;
    if (Object.hasOwn(MIGRATE, id)) return MIGRATE[id];
    return DEFAULT_PALETTE;
  }
  function entitled() {
    try {
      if (window.NativeBilling) return localStorage.getItem('homelab-power-pro') === 'true';
      return localStorage.getItem('homelab-power-preview-pro') === 'true' || localStorage.getItem('homelab-power-pro') === 'true';
    } catch { return false; }
  }
  function isFree(id) { return FREE_THEMES.includes(id); }
  try { mode = localStorage.getItem(THEME_KEY); } catch {}
  try {
    const saved = localStorage.getItem(PALETTE_KEY);
    if (saved) {
      const next = migrate(saved);
      palette = next;
      if (next !== saved) {
        try { localStorage.setItem(PALETTE_KEY, next); } catch {}
      }
    }
  } catch {}
  if (mode === 'system') mode = null;
  if (!['light', 'dark'].includes(mode)) mode = null;
  function resolveMode() {
    return mode === 'light' || mode === 'dark' ? mode : (media.matches ? 'light' : 'dark');
  }
  function resolvePalette() {
    return isFree(palette) || entitled() ? palette : DEFAULT_PALETTE;
  }
  function apply() {
    const theme = resolveMode();
    const shown = resolvePalette();
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.palette = shown;
    root.dataset.paletteChoice = palette;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = (BAR[shown] || BAR[DEFAULT_PALETTE])[theme];
    const button = document.getElementById('theme');
    if (button) {
      button.textContent = theme === 'light' ? 'Dark mode' : 'Light mode';
      button.setAttribute('aria-label', `Switch to ${theme === 'light' ? 'dark' : 'light'} mode`);
      button.setAttribute('aria-pressed', String(theme === 'light'));
    }
    document.querySelectorAll('input[name="palette"]').forEach((input) => {
      input.checked = input.value === palette;
    });
  }
  function setPalette(next) {
    const id = migrate(next);
    if (!THEMES.includes(id)) return;
    palette = id;
    try { localStorage.setItem(PALETTE_KEY, palette); } catch {}
    apply();
  }
  apply();
  media.addEventListener('change', () => { if (!mode) apply(); });
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    const button = document.getElementById('theme');
    if (!button) return;
    button.addEventListener('click', () => {
      mode = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      apply();
      try { localStorage.setItem(THEME_KEY, mode); } catch {}
    });
  });
  window.HomelabTheme = {
    apply,
    choice: () => palette,
    migrate,
    freeThemes: FREE_THEMES.slice(),
    list: THEMES.slice(),
    defaultPalette: DEFAULT_PALETTE,
    setPalette,
    setMode(next) {
      mode = next === 'light' || next === 'dark' ? next : null;
      try { localStorage.setItem(THEME_KEY, next || 'system'); } catch {}
      apply();
    }
  };
  window.addEventListener('power:pro', apply);
})();
