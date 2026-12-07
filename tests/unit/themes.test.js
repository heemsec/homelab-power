'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function lin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
function contrast(a, b) {
  const L1 = lum(a), L2 = lum(b);
  return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
}

const pairs = [
  ['homelab text', '#FFFFFF', '#0B1628'],
  ['homelab muted', '#A9C4D8', '#12233A'],
  ['homelab button', '#0B1628', '#7EC8F2'],
  ['homelab light text', '#0B1628', '#F7FBFE'],
  ['homelab light button', '#FFFFFF', '#316AD7'],
  ['homelab navy on mid blue', '#0B1628', '#3D8FE0'],
  ['homelab light heavy', '#8a4b00', '#ffffff'],
  ['cyber text', '#E5E7EB', '#0B0F19'],
  ['cyber muted on card', '#9CA3AF', '#1F2937'],
  ['cyber button', '#06281F', '#34D399'],
  ['cyber light button', '#FFFFFF', '#047857'],
  ['nordic text', '#E2E8F0', '#0F172A'],
  ['nordic muted card', '#94A3B8', '#1E293B'],
  ['nordic button', '#042F2E', '#22D3EE'],
  ['nordic light button', '#ECFEFF', '#0E7490'],
  ['amber text', '#F5F5F5', '#121212'],
  ['amber label', '#B3B3B3', '#282828'],
  ['amber button', '#1C1917', '#F59E0B'],
  ['amber heavy', '#7DD3FC', '#282828'],
  ['amber light heavy', '#0369A1', '#FFFFFF'],
  ['amber light button', '#1C1917', '#D97706'],
  ['over on dark', '#FF8A80', '#121212'],
  ['over on light', '#9B2335', '#FFFFFF'],
  ['graphite text', '#EDEDEF', '#0F1012'],
  ['graphite muted', '#A3A4AB', '#18191C'],
  ['graphite button', '#0F1012', '#7EC8F2'],
  ['graphite light text', '#16171A', '#F6F6F7'],
  ['graphite light button', '#FFFFFF', '#316AD7'],
  ['graphite light muted', '#565760', '#FFFFFF'],
  ['rack-green text', '#E9F4EE', '#09110D'],
  ['rack-green button', '#05110B', '#5FE0A3'],
  ['rack-green light text', '#0B1A12', '#F3F8F5'],
  ['rack-green light button', '#FFFFFF', '#0F6B44'],
  ['amber-console text', '#F4EFE9', '#121110'],
  ['amber-console button', '#1A1207', '#F5B95E'],
  ['amber-console light text', '#1F1A14', '#FAF7F2'],
  ['amber-console light button', '#FFFFFF', '#8A4F00'],
  ['gnome text', '#FFFFFF', '#242424'],
  ['gnome muted', '#C0BFBC', '#303030'],
  ['gnome button', '#1E1E1E', '#81D0FF'],
  ['gnome light text', '#2E2E2E', '#FAFAFA'],
  ['gnome light button', '#FFFFFF', '#0461BE'],
  ['kde text', '#FCFCFC', '#1B1E20'],
  ['kde muted', '#A1A9B1', '#232629'],
  ['kde button', '#1B1E20', '#3DAEE9'],
  ['kde light text', '#232627', '#EFF0F1'],
  ['kde light button', '#FFFFFF', '#1A6496'],
  ['night-rack text', '#FFFFFF', '#0B1628'],
  ['night-rack muted', '#A9C4D8', '#12233A'],
  ['classic light text', '#0B1628', '#F7FBFE'],
  ['classic light button', '#FFFFFF', '#316AD7'],
];

test('every theme pair clears WCAG AA for normal text', () => {
  for (const [name, fg, bg] of pairs) {
    const ratio = contrast(fg, bg);
    assert.ok(ratio >= 4.5, `${name} is ${ratio.toFixed(2)}:1`);
  }
});

test('amber heavy load is not the same hue as the amber accent', () => {
  assert.notEqual('#7DD3FC'.toLowerCase(), '#f59e0b');
  assert.ok(contrast('#7DD3FC', '#F59E0B') >= 1.2);
});
