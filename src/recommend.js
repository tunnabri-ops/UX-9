'use strict';

const {
  normalizeHex, hexToHsl, hslToHex, contrastRatio, fixContrast, round2, HARMONIES, clamp,
} = require('./color');

const PRODUCT_TYPES = [
  'dashboard', 'landing', 'ecommerce', 'mobile-app', 'blog',
  'portfolio', 'saas', 'admin', 'documentation', 'marketing',
];
const AUDIENCES = ['general', 'developers', 'enterprise', 'consumers', 'students', 'creators'];
const TONES = ['professional', 'playful', 'bold', 'minimal', 'elegant', 'friendly'];
const DENSITIES = ['compact', 'comfortable', 'spacious'];
const MODES = ['light', 'dark'];

const DEFAULT_BRIEF = {
  productType: 'saas',
  audience: 'general',
  tone: 'professional',
  density: 'comfortable',
  mode: 'light',
  brandColor: null,
};

// Deterministic base hues used when no brand colour is supplied.
const TONE_HUES = { professional: 221, playful: 262, bold: 8, minimal: 210, elegant: 275, friendly: 160 };
const TONE_HARMONY = {
  professional: 'analogous',
  playful: 'triadic',
  bold: 'complementary',
  minimal: 'monochromatic',
  elegant: 'analogous',
  friendly: 'split-complementary',
};
const TONE_SATURATION = { professional: 72, playful: 85, bold: 88, minimal: 38, elegant: 45, friendly: 68 };
const TYPE_RATIOS = { professional: 1.25, playful: 1.25, bold: 1.333, minimal: 1.2, elegant: 1.25, friendly: 1.25 };
const FONT_PAIRS = {
  professional: { heading: 'Inter', body: 'Inter', mono: 'JetBrains Mono' },
  playful: { heading: 'Baloo 2', body: 'Nunito', mono: 'JetBrains Mono' },
  bold: { heading: 'Archivo', body: 'Inter', mono: 'IBM Plex Mono' },
  minimal: { heading: 'Inter', body: 'Inter', mono: 'IBM Plex Mono' },
  elegant: { heading: 'Playfair Display', body: 'Source Sans 3', mono: 'IBM Plex Mono' },
  friendly: { heading: 'Poppins', body: 'Inter', mono: 'JetBrains Mono' },
};

const LAYOUTS = {
  dashboard: {
    pattern: 'sidebar + topbar + card grid',
    rationale: 'Persistent navigation keeps many sections one click away; a card grid lets metrics be scanned and rearranged without redesigning the page.',
  },
  admin: {
    pattern: 'sidebar + topbar + data tables',
    rationale: 'Admin work is list-and-detail: dense tables with row actions beat cards when operators process records in bulk.',
  },
  landing: {
    pattern: 'single column, hero first, alternating sections',
    rationale: 'One reading path with a single primary call to action; alternating sections separate proof, features and pricing without competing columns.',
  },
  marketing: {
    pattern: 'single column, hero first, alternating sections',
    rationale: 'A linear story converts better than a grid of equal choices; each section ends with the same call to action.',
  },
  ecommerce: {
    pattern: 'topbar + filter rail + product grid',
    rationale: 'Shoppers narrow by facets, then compare in a uniform grid; consistent card size keeps prices and images comparable.',
  },
  'mobile-app': {
    pattern: 'bottom tab bar + stacked cards',
    rationale: 'Thumb-reachable primary navigation and one-column cards match how phones are held and scrolled.',
  },
  blog: {
    pattern: 'centred reading column (max 68ch) + related rail',
    rationale: 'Line length around 65 characters is the most readable; everything else stays out of the reading path.',
  },
  portfolio: {
    pattern: 'large hero + masonry work grid',
    rationale: 'The work is the argument: big imagery first, minimal chrome, case studies one click deep.',
  },
  saas: {
    pattern: 'sidebar + topbar + content canvas',
    rationale: 'A stable app shell (navigation, search, account) with a flexible canvas suits tools users return to daily.',
  },
  documentation: {
    pattern: 'left nav tree + reading column + on-page contents',
    rationale: 'Readers arrive mid-manual from search: the tree orients them, the contents rail shows where they are on the page.',
  },
};

const COMPONENTS = {
  dashboard: ['sidebar nav', 'topbar with search', 'stat cards', 'charts', 'data table', 'date-range picker', 'empty states', 'toast notifications'],
  admin: ['sidebar nav', 'data table with bulk actions', 'filters', 'pagination', 'detail drawer', 'confirmation dialogs', 'audit log', 'role badges'],
  landing: ['hero', 'logo strip', 'feature sections', 'testimonials', 'pricing table', 'FAQ accordion', 'CTA banner', 'footer'],
  marketing: ['hero', 'logo strip', 'feature sections', 'testimonials', 'pricing table', 'FAQ accordion', 'CTA banner', 'footer'],
  ecommerce: ['topbar with cart', 'category nav', 'filter rail', 'product cards', 'product gallery', 'cart drawer', 'checkout steps', 'order status'],
  'mobile-app': ['bottom tab bar', 'stacked cards', 'pull-to-refresh', 'bottom sheets', 'search', 'profile screen', 'settings list', 'push-notification prompts'],
  blog: ['article header', 'reading column', 'table of contents', 'author card', 'related posts', 'newsletter signup', 'code blocks', 'comments'],
  portfolio: ['hero', 'work grid', 'case-study pages', 'about section', 'services list', 'testimonials', 'contact form', 'footer'],
  saas: ['app shell', 'sidebar nav', 'command palette', 'data table', 'forms with inline validation', 'settings pages', 'billing page', 'empty states'],
  documentation: ['nav tree', 'search', 'reading column', 'code blocks with copy', 'callouts', 'version switcher', 'prev/next links', 'feedback widget'],
};

function validateBrief(input) {
  const errors = [];
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['brief must be an object'], brief: null };
  }
  const brief = { ...DEFAULT_BRIEF };
  const check = (field, allowed) => {
    if (input[field] === undefined) return;
    if (!allowed.includes(input[field])) {
      errors.push(`${field} must be one of: ${allowed.join(', ')} (got ${JSON.stringify(input[field])})`);
    } else {
      brief[field] = input[field];
    }
  };
  check('productType', PRODUCT_TYPES);
  check('audience', AUDIENCES);
  check('tone', TONES);
  check('density', DENSITIES);
  check('mode', MODES);
  if (input.brandColor !== undefined && input.brandColor !== null && input.brandColor !== '') {
    const normalized = normalizeHex(input.brandColor);
    if (!normalized) errors.push(`brandColor must be a hex colour like #2563eb (got ${JSON.stringify(input.brandColor)})`);
    else brief.brandColor = normalized;
  }
  const known = new Set([...Object.keys(DEFAULT_BRIEF)]);
  for (const key of Object.keys(input)) {
    if (!known.has(key)) errors.push(`unknown field: ${key}`);
  }
  return { valid: errors.length === 0, errors, brief: errors.length === 0 ? brief : null };
}

function buildPalette(brief) {
  const dark = brief.mode === 'dark';
  const harmonyName = TONE_HARMONY[brief.tone];
  const harmony = HARMONIES[harmonyName];

  let baseHue;
  let baseSaturation;
  if (brief.brandColor) {
    const hsl = hexToHsl(brief.brandColor);
    baseHue = hsl.h;
    // A near-grey brand colour still needs a usable accent saturation.
    baseSaturation = clamp(Math.max(hsl.s, 35), 35, 92);
  } else {
    baseHue = TONE_HUES[brief.tone];
    baseSaturation = TONE_SATURATION[brief.tone];
  }
  if (brief.audience === 'enterprise') baseSaturation = clamp(baseSaturation - 12, 30, 92);
  if (brief.audience === 'students' || brief.audience === 'creators') {
    baseSaturation = clamp(baseSaturation + 6, 30, 95);
  }

  const primaryLightness = dark ? 68 : 48;
  const raw = {
    primary: hslToHex({ h: baseHue, s: baseSaturation, l: primaryLightness }),
    secondary: hslToHex({
      h: baseHue + harmony.secondary,
      s: clamp(baseSaturation - 10, 25, 92),
      l: dark ? 66 : 50,
    }),
    accent: hslToHex({
      h: baseHue + harmony.accent,
      s: clamp(baseSaturation + 4, 30, 95),
      l: dark ? 70 : 52,
    }),
    background: hslToHex({ h: baseHue, s: dark ? 24 : 30, l: dark ? 9 : 98 }),
    surface: hslToHex({ h: baseHue, s: dark ? 20 : 24, l: dark ? 14 : 100 }),
    text: hslToHex({ h: baseHue, s: dark ? 18 : 32, l: dark ? 92 : 14 }),
    textMuted: hslToHex({ h: baseHue, s: dark ? 14 : 18, l: dark ? 68 : 42 }),
    border: hslToHex({ h: baseHue, s: dark ? 16 : 22, l: dark ? 24 : 88 }),
    success: hslToHex({ h: 145, s: 62, l: dark ? 58 : 36 }),
    warning: hslToHex({ h: 38, s: 92, l: dark ? 62 : 42 }),
    danger: hslToHex({ h: 4, s: 74, l: dark ? 66 : 46 }),
    info: hslToHex({ h: 205, s: 82, l: dark ? 64 : 42 }),
  };
  raw.onPrimary = dark ? '#0b1020' : '#ffffff';

  // Enforce WCAG AA (4.5:1) for every text-bearing pair, fixing by
  // lightness and recording before/after for each change.
  const fixes = [];
  const enforce = (fgKey, bgKey, target = 4.5) => {
    const result = fixContrast(raw[fgKey], raw[bgKey], target);
    if (result.adjusted) {
      fixes.push({
        pair: `${fgKey} on ${bgKey}`,
        from: raw[fgKey],
        to: result.color,
        contrastBefore: result.before,
        contrastAfter: result.after,
        target,
      });
      raw[fgKey] = result.color;
    }
  };
  enforce('text', 'background');
  enforce('text', 'surface');
  enforce('textMuted', 'background');
  enforce('textMuted', 'surface');
  // Button labels: move the primary itself so white/dark label text passes,
  // which also keeps primary usable as a link colour on the background.
  const onPrimaryFix = fixContrast(raw.primary, raw.onPrimary, 4.5);
  if (onPrimaryFix.adjusted) {
    fixes.push({
      pair: `onPrimary on primary`,
      from: raw.primary,
      to: onPrimaryFix.color,
      contrastBefore: onPrimaryFix.before,
      contrastAfter: onPrimaryFix.after,
      target: 4.5,
    });
    raw.primary = onPrimaryFix.color;
  }
  // Primary doubles as the link colour, so it must also pass on background.
  // Moving it further from the background only helps the onPrimary pair.
  enforce('primary', 'background');
  enforce('success', 'background');
  enforce('warning', 'background');
  enforce('danger', 'background');
  enforce('info', 'background');

  const pairs = [
    ['text', 'background'], ['text', 'surface'],
    ['textMuted', 'background'], ['textMuted', 'surface'],
    ['onPrimary', 'primary'],
    ['primary', 'background'], ['accent', 'background'],
    ['success', 'background'], ['warning', 'background'],
    ['danger', 'background'], ['info', 'background'],
  ].map(([fg, bg]) => {
    const ratio = round2(contrastRatio(raw[fg], raw[bg]));
    return { foreground: fg, background: bg, ratio, aa: ratio >= 4.5, aaLarge: ratio >= 3 };
  });

  return {
    harmony: harmonyName,
    baseHue: Math.round(baseHue),
    colors: raw,
    contrast: pairs,
    fixes,
  };
}

function buildTypeScale(brief) {
  const base = brief.density === 'compact' ? 14 : brief.density === 'spacious' ? 17 : 16;
  const ratio = TYPE_RATIOS[brief.tone];
  const steps = [
    ['xs', -2], ['sm', -1], ['base', 0], ['lg', 1], ['xl', 2],
    ['2xl', 3], ['3xl', 4], ['4xl', 5], ['display', 6],
  ];
  const sizes = {};
  for (const [name, exponent] of steps) {
    sizes[name] = Math.round(base * Math.pow(ratio, exponent) * 10) / 10;
  }
  return {
    base,
    ratio,
    fonts: FONT_PAIRS[brief.tone],
    sizes,
    lineHeights: { tight: 1.15, snug: 1.3, normal: 1.5, relaxed: 1.65 },
    weights: { regular: 400, medium: 500, semibold: 600, bold: 700 },
  };
}

function buildSpacing(brief) {
  // Every step stays on the 4px grid; density shifts which steps are used.
  const unit = 4;
  const stepsByDensity = {
    compact: [0, 1, 2, 3, 4, 5, 6, 8, 12, 16],
    comfortable: [0, 1, 2, 3, 4, 6, 8, 12, 16, 24],
    spacious: [0, 2, 3, 4, 6, 8, 12, 16, 24, 32],
  };
  const scale = {};
  stepsByDensity[brief.density].forEach((step, index) => {
    scale[index] = step * unit;
  });
  return { unit, scale };
}

function buildShape(brief) {
  const radiusByTone = {
    professional: { sm: 6, md: 10, lg: 14, xl: 20, full: 9999 },
    playful: { sm: 10, md: 16, lg: 24, xl: 32, full: 9999 },
    bold: { sm: 2, md: 4, lg: 8, xl: 12, full: 9999 },
    minimal: { sm: 4, md: 8, lg: 12, xl: 16, full: 9999 },
    elegant: { sm: 2, md: 6, lg: 10, xl: 16, full: 9999 },
    friendly: { sm: 8, md: 14, lg: 20, xl: 28, full: 9999 },
  };
  const dark = brief.mode === 'dark';
  const shadow = (alpha) => (dark
    ? `0 1px 2px rgba(0,0,0,${alpha}), 0 4px 16px rgba(0,0,0,${alpha})`
    : `0 1px 2px rgba(16,24,40,${alpha / 2}), 0 4px 16px rgba(16,24,40,${alpha / 2})`);
  return {
    radius: radiusByTone[brief.tone],
    shadows: { sm: shadow(0.12), md: shadow(0.18), lg: shadow(0.28) },
  };
}

function recommend(input = {}) {
  const { valid, errors, brief } = validateBrief(input);
  if (!valid) {
    const error = new Error(`Invalid brief: ${errors.join('; ')}`);
    error.errors = errors;
    throw error;
  }
  const palette = buildPalette(brief);
  const layout = LAYOUTS[brief.productType];
  const densityNote = {
    compact: 'Compact density: 14px base type, tight spacing steps, 32-36px control height.',
    comfortable: 'Comfortable density: 16px base type, 40px control height, generous card padding.',
    spacious: 'Spacious density: 17px base type, larger spacing steps, wide section gaps.',
  }[brief.density];
  const audienceNote = {
    general: 'Write labels in plain language; avoid jargon in navigation.',
    developers: 'Monospace for code and IDs, keyboard shortcuts, copy buttons on snippets.',
    enterprise: 'Restrained saturation, explicit status text (not colour alone), audit-friendly tables.',
    consumers: 'Large touch targets (44px+), one primary action per screen, plain-language errors.',
    students: 'Encouraging empty states, progress indicators, forgiving forms with examples.',
    creators: 'Media-first surfaces, drag-and-drop affordances, preview before publish.',
  }[brief.audience];

  return {
    brief,
    palette,
    typography: buildTypeScale(brief),
    spacing: buildSpacing(brief),
    shape: buildShape(brief),
    layout: { ...layout, densityNote, audienceNote },
    components: COMPONENTS[brief.productType],
  };
}

module.exports = {
  recommend,
  validateBrief,
  buildPalette,
  buildTypeScale,
  buildSpacing,
  buildShape,
  PRODUCT_TYPES,
  AUDIENCES,
  TONES,
  DENSITIES,
  MODES,
  DEFAULT_BRIEF,
};
