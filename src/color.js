'use strict';

// Colour maths: hex/RGB/HSL conversion, WCAG 2.1 relative luminance and
// contrast ratios, harmony generation, and lightness-based contrast fixing.

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeHex(input) {
  if (typeof input !== 'string') return null;
  let hex = input.trim().toLowerCase();
  if (!hex.startsWith('#')) hex = `#${hex}`;
  if (/^#[0-9a-f]{3}$/.test(hex)) {
    hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
}

function hexToRgb(hex) {
  const normalized = normalizeHex(hex);
  if (!normalized) throw new Error(`Invalid hex colour: ${hex}`);
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

function rgbToHex({ r, g, b }) {
  const part = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lightness = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: lightness * 100 };
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue;
  if (max === rn) hue = ((gn - bn) / delta) % 6;
  else if (max === gn) hue = (bn - rn) / delta + 2;
  else hue = (rn - gn) / delta + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  return { h: hue, s: saturation * 100, l: lightness * 100 };
}

function hslToRgb({ h, s, l }) {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const light = clamp(l, 0, 100) / 100;
  const chroma = (1 - Math.abs(2 * light - 1)) * sat;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - chroma / 2;
  let rgb;
  if (hue < 60) rgb = [chroma, x, 0];
  else if (hue < 120) rgb = [x, chroma, 0];
  else if (hue < 180) rgb = [0, chroma, x];
  else if (hue < 240) rgb = [0, x, chroma];
  else if (hue < 300) rgb = [x, 0, chroma];
  else rgb = [chroma, 0, x];
  return {
    r: Math.round((rgb[0] + m) * 255),
    g: Math.round((rgb[1] + m) * 255),
    b: Math.round((rgb[2] + m) * 255),
  };
}

function hslToHex(hsl) {
  return rgbToHex(hslToRgb(hsl));
}

function hexToHsl(hex) {
  return rgbToHsl(hexToRgb(hex));
}

// WCAG 2.1 relative luminance.
function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const channel = (v) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Adjust the lightness of `foreground` (hue and saturation preserved) in
 * 1-point steps until it reaches `target` contrast against `background`.
 * Direction is chosen by which side of the background the foreground sits
 * on; if that direction cannot reach the target, the other is tried.
 * Returns before/after so callers can report the fix.
 */
function fixContrast(foreground, background, target = 4.5) {
  const before = contrastRatio(foreground, background);
  if (before >= target) {
    return { color: normalizeHex(foreground), before: round2(before), after: round2(before), adjusted: false };
  }
  const hsl = hexToHsl(foreground);
  const bgLuminance = relativeLuminance(background);
  const fgLuminance = relativeLuminance(foreground);
  const preferred = fgLuminance >= bgLuminance ? 1 : -1;

  for (const direction of [preferred, -preferred]) {
    for (let step = 1; step <= 100; step += 1) {
      const lightness = hsl.l + direction * step;
      if (lightness < 0 || lightness > 100) break;
      const candidate = hslToHex({ h: hsl.h, s: hsl.s, l: lightness });
      const ratio = contrastRatio(candidate, background);
      if (ratio >= target) {
        return { color: candidate, before: round2(before), after: round2(ratio), adjusted: true };
      }
    }
  }
  // Extremes: pure black or white, whichever contrasts more.
  const black = contrastRatio('#000000', background);
  const white = contrastRatio('#ffffff', background);
  const color = black >= white ? '#000000' : '#ffffff';
  return { color, before: round2(before), after: round2(Math.max(black, white)), adjusted: true };
}

const HARMONIES = {
  analogous: { secondary: 30, accent: -30 },
  complementary: { secondary: 180, accent: 150 },
  triadic: { secondary: 120, accent: 240 },
  'split-complementary': { secondary: 150, accent: 210 },
  monochromatic: { secondary: 0, accent: 0 },
};

module.exports = {
  clamp,
  normalizeHex,
  hexToRgb,
  rgbToHex,
  rgbToHsl,
  hslToRgb,
  hslToHex,
  hexToHsl,
  relativeLuminance,
  contrastRatio,
  fixContrast,
  round2,
  HARMONIES,
};
