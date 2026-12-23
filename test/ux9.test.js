'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  normalizeHex, hexToHsl, hslToHex, contrastRatio, fixContrast, relativeLuminance,
} = require('../src/color');
const { recommend, validateBrief } = require('../src/recommend');
const { auditTokens } = require('../src/audit');
const { formatRecommendation, toTokens } = require('../src/exporters');
const { createServer } = require('../src/server');
const { handleMessage } = require('../src/mcp');

const CLI = path.join(__dirname, '..', 'bin', 'ux9.js');

// --- Colour maths -----------------------------------------------------------

test('black on white contrast is 21:1', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff') * 100) / 100, 21);
});

test('identical colours have contrast 1:1', () => {
  assert.equal(contrastRatio('#2563eb', '#2563eb'), 1);
});

test('known WCAG value: #767676 on white is about 4.54:1', () => {
  const ratio = contrastRatio('#767676', '#ffffff');
  assert.ok(Math.abs(ratio - 4.54) < 0.02, `got ${ratio}`);
});

test('known WCAG value: #777777 on white fails AA at about 4.48:1', () => {
  const ratio = contrastRatio('#777777', '#ffffff');
  assert.ok(ratio < 4.5 && ratio > 4.4, `got ${ratio}`);
});

test('relative luminance of white is 1 and black is 0', () => {
  assert.equal(relativeLuminance('#ffffff'), 1);
  assert.equal(relativeLuminance('#000000'), 0);
});

test('hex normalisation expands shorthand and rejects junk', () => {
  assert.equal(normalizeHex('#ABC'), '#aabbcc');
  assert.equal(normalizeHex('2563EB'), '#2563eb');
  assert.equal(normalizeHex('#12'), null);
  assert.equal(normalizeHex('blue'), null);
  assert.equal(normalizeHex(42), null);
});

test('HSL round-trip preserves colour within rounding', () => {
  for (const hex of ['#2563eb', '#e11d48', '#16a34a', '#f59e0b', '#111827']) {
    const back = hslToHex(hexToHsl(hex));
    const drift = Math.abs(contrastRatio(hex, back) - 1);
    assert.ok(drift < 0.02, `${hex} -> ${back}`);
  }
});

test('fixContrast darkens a failing grey until AA passes, reporting before/after', () => {
  const result = fixContrast('#999999', '#ffffff', 4.5);
  assert.equal(result.adjusted, true);
  assert.ok(result.before < 4.5);
  assert.ok(result.after >= 4.5);
  assert.ok(contrastRatio(result.color, '#ffffff') >= 4.5);
});

test('fixContrast leaves a passing colour untouched', () => {
  const result = fixContrast('#111827', '#ffffff', 4.5);
  assert.equal(result.adjusted, false);
  assert.equal(result.color, '#111827');
});

test('fixContrast can lighten against a dark background', () => {
  const result = fixContrast('#334155', '#0b1020', 4.5);
  assert.equal(result.adjusted, true);
  assert.ok(contrastRatio(result.color, '#0b1020') >= 4.5);
});

// --- Recommendation ---------------------------------------------------------

test('recommendation is deterministic for the same brief', () => {
  const brief = { productType: 'dashboard', tone: 'playful', mode: 'dark', brandColor: '#7c3aed' };
  assert.deepEqual(recommend(brief), recommend(brief));
});

test('different tones produce different palettes', () => {
  const a = recommend({ tone: 'professional' }).palette.colors.primary;
  const b = recommend({ tone: 'bold' }).palette.colors.primary;
  assert.notEqual(a, b);
});

test('every text pair in a light recommendation meets AA', () => {
  const rec = recommend({ productType: 'saas', tone: 'professional', mode: 'light' });
  for (const pair of rec.palette.contrast) {
    if (['accent'].includes(pair.foreground)) continue; // decorative, AA-large only
    assert.ok(pair.aa, `${pair.foreground} on ${pair.background} = ${pair.ratio}`);
  }
});

test('every text pair in a dark recommendation meets AA', () => {
  const rec = recommend({ productType: 'dashboard', tone: 'elegant', mode: 'dark', brandColor: '#f59e0b' });
  for (const pair of rec.palette.contrast) {
    if (['accent'].includes(pair.foreground)) continue;
    assert.ok(pair.aa, `${pair.foreground} on ${pair.background} = ${pair.ratio}`);
  }
});

test('a pale brand colour gets contrast-fixed and the fix is reported', () => {
  const rec = recommend({ brandColor: '#fde68a', mode: 'light' });
  assert.ok(rec.palette.fixes.length >= 1);
  const onPrimary = rec.palette.contrast.find((p) => p.foreground === 'onPrimary');
  assert.ok(onPrimary.aa, `onPrimary ratio ${onPrimary.ratio}`);
  for (const fix of rec.palette.fixes) {
    assert.ok(fix.contrastAfter >= fix.target);
    assert.ok(fix.contrastBefore < fix.target);
  }
});

test('brief validation rejects bad enum values, bad hex and unknown fields', () => {
  const result = validateBrief({ tone: 'loud', brandColor: 'red', surprise: true });
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 3);
  assert.throws(() => recommend({ tone: 'loud' }), /Invalid brief/);
});

test('brief defaults fill in missing fields', () => {
  const rec = recommend({});
  assert.equal(rec.brief.productType, 'saas');
  assert.equal(rec.brief.mode, 'light');
  assert.ok(rec.components.length >= 6);
  assert.ok(rec.layout.pattern.length > 0);
  assert.ok(rec.layout.rationale.length > 20);
});

test('type scale follows the modular ratio', () => {
  const rec = recommend({ tone: 'bold', density: 'comfortable' });
  const { sizes, ratio } = rec.typography;
  assert.equal(sizes.base, 16);
  assert.ok(Math.abs(sizes.lg / sizes.base - ratio) < 0.02);
  assert.ok(Math.abs(sizes.xl / sizes.lg - ratio) < 0.02);
  assert.ok(sizes.display > sizes['4xl']);
});

test('density changes base type size and spacing', () => {
  const compact = recommend({ density: 'compact' });
  const spacious = recommend({ density: 'spacious' });
  assert.ok(compact.typography.base < spacious.typography.base);
  assert.ok(compact.spacing.scale[6] < spacious.spacing.scale[6]);
});

test('each product type gets its own layout and component checklist', () => {
  const dashboard = recommend({ productType: 'dashboard' });
  const blog = recommend({ productType: 'blog' });
  assert.notEqual(dashboard.layout.pattern, blog.layout.pattern);
  assert.ok(blog.components.some((c) => c.includes('reading')));
});

// --- Exporters --------------------------------------------------------------

test('CSS export contains every colour token as a variable', () => {
  const rec = recommend({ brandColor: '#0ea5e9' });
  const css = formatRecommendation(rec, 'css');
  assert.match(css, /:root \{/);
  assert.ok(css.includes(`--color-primary: ${rec.palette.colors.primary};`));
  assert.ok(css.includes('--font-size-base: 16px;'));
  assert.ok(css.includes('--spacing-4:'));
});

test('JSON export round-trips through the auditor with a high score', () => {
  const rec = recommend({ productType: 'ecommerce', tone: 'friendly' });
  const tokens = JSON.parse(formatRecommendation(rec, 'json'));
  const audit = auditTokens(tokens);
  assert.ok(audit.score >= 90, `score ${audit.score}: ${JSON.stringify(audit.issues)}`);
});

test('Tailwind export is a loadable config shape', () => {
  const rec = recommend({});
  const snippet = formatRecommendation(rec, 'tailwind');
  assert.match(snippet, /module\.exports = \{/);
  assert.match(snippet, /extend: \{/);
  const fakeModule = { exports: {} };
  new Function('module', snippet)(fakeModule);
  assert.equal(fakeModule.exports.theme.extend.color.primary, rec.palette.colors.primary);
});

test('DESIGN.md includes brief, contrast table and checklist', () => {
  const rec = recommend({ productType: 'landing', tone: 'bold' });
  const md = formatRecommendation(rec, 'design-md');
  assert.match(md, /# Design brief/);
  assert.match(md, /Contrast \(WCAG 2\.1\)/);
  assert.match(md, /- \[ \] hero/);
  assert.ok(md.includes(rec.palette.colors.primary));
});

test('unknown export format throws', () => {
  assert.throws(() => formatRecommendation(recommend({}), 'pdf'), /Unknown format/);
});

// --- Audit ------------------------------------------------------------------

test('audit catches a planted contrast failure', () => {
  const audit = auditTokens({
    color: { primary: '#2563eb', background: '#ffffff', text: '#cccccc', onPrimary: '#ffffff' },
    fontSize: { base: '16px', lg: '20px', xl: '25px' },
    spacing: { 1: '4px', 2: '8px', 3: '16px' },
    borderRadius: { md: '8px' },
  });
  const contrastIssue = audit.issues.find((i) => i.code === 'contrast');
  assert.ok(contrastIssue, JSON.stringify(audit.issues));
  assert.match(contrastIssue.message, /text \(#cccccc\) on background/);
  assert.ok(audit.score < 90);
});

test('audit flags off-grid spacing and near-duplicate steps', () => {
  const audit = auditTokens({
    color: { primary: '#1d4ed8', background: '#ffffff', text: '#111827' },
    spacing: [4, 7, 16, 18, 64],
    fontSize: { base: 16, lg: 20, xl: 25 },
  });
  const codes = audit.issues.map((i) => i.code);
  assert.ok(codes.includes('spacing-grid'), codes.join(','));
  assert.ok(codes.includes('spacing-near-duplicate'), codes.join(','));
});

test('audit flags a type-scale break', () => {
  const audit = auditTokens({
    color: { primary: '#1d4ed8', background: '#ffffff', text: '#111827' },
    fontSize: { sm: 14, base: 16, lg: 18, xl: 40, display: 44 },
    spacing: [4, 8, 16, 32],
  });
  assert.ok(audit.issues.some((i) => i.code === 'type-scale-break'));
});

test('audit scores an empty token set low and rejects non-objects', () => {
  const audit = auditTokens({});
  assert.ok(audit.score <= 60, `score ${audit.score}`);
  assert.equal(audit.grade, audit.score >= 40 ? 'D' : 'F');
  assert.throws(() => auditTokens([1, 2]), /must be a JSON object/);
});

test('audit accepts rem sizes and colors alias', () => {
  const audit = auditTokens({
    colors: { primary: '#1d4ed8', background: '#ffffff', text: '#111827', onPrimary: '#ffffff' },
    fontSize: { base: '1rem', lg: '1.25rem', xl: '1.5625rem' },
    spacing: { 1: '0.25rem', 2: '0.5rem', 3: '1rem' },
    borderRadius: { md: '0.5rem' },
  });
  assert.equal(audit.checked.fontSizes, 3);
  assert.ok(audit.score >= 90, JSON.stringify(audit.issues));
});

// --- CLI, studio API, MCP ---------------------------------------------------

test('CLI recommend prints a summary and honours flags', () => {
  const out = execFileSync(process.execPath, [CLI, 'recommend', '--product', 'blog', '--tone', 'elegant', '--mode', 'dark'], { encoding: 'utf8' });
  assert.match(out, /elegant blog \(dark/);
  assert.match(out, /Layout:/);
});

test('CLI audit exits non-zero for a failing token file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ux9-'));
  const file = path.join(dir, 'tokens.json');
  fs.writeFileSync(file, JSON.stringify({ color: { text: '#dddddd', background: '#ffffff' } }));
  assert.throws(
    () => execFileSync(process.execPath, [CLI, 'audit', file], { encoding: 'utf8' }),
    (error) => error.status === 1 && /Score:/.test(error.stdout),
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('studio API serves health, recommend and audit', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.ok, true);

    const home = await (await fetch(`${base}/`)).text();
    assert.match(home, /UX-9 Studio/);

    const rec = await (await fetch(`${base}/api/recommend`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ productType: 'mobile-app', tone: 'playful', format: 'css' }),
    })).json();
    assert.match(rec.output, /--color-primary:/);
    assert.ok(rec.recommendation.palette.colors.primary);

    const bad = await fetch(`${base}/api/recommend`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tone: 'loud' }),
    });
    assert.equal(bad.status, 400);

    const audit = await (await fetch(`${base}/api/audit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tokens: { color: { text: '#cccccc', background: '#ffffff' } } }),
    })).json();
    assert.ok(audit.audit.score < 100);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('MCP handles initialize, tools/list and tools/call', () => {
  const init = handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, 'ux-9');

  const list = handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['recommend_design_system', 'audit_tokens']);

  const call = handleMessage({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'recommend_design_system', arguments: { productType: 'dashboard', format: 'summary' } },
  });
  assert.equal(call.result.isError, false);
  assert.match(call.result.content[0].text, /dashboard/);

  const auditCall = handleMessage({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'audit_tokens', arguments: { tokens: toTokens(recommend({})) } },
  });
  const parsed = JSON.parse(auditCall.result.content[0].text);
  assert.ok(parsed.score >= 90);

  const unknown = handleMessage({ jsonrpc: '2.0', id: 5, method: 'nope' });
  assert.equal(unknown.error.code, -32601);
  assert.equal(handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});
