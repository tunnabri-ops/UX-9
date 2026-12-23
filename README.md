# UX-9

A deterministic design-system recommender. Give it a brief — product type,
audience, tone, density, dark/light mode, optional brand colour — and it
returns a colour palette with WCAG-checked contrast, a modular type scale,
spacing/radius/shadow tokens, a layout pattern with rationale, and a
component checklist. The same brief always produces the same system, so
output can be committed, diffed and reviewed.

Zero dependencies. Node.js 18 or newer.

Inspired by [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) — an AI skill that gives an agent design intelligence for building professional UI/UX. UX-9 is an original, rule-based implementation of that idea: no copied code, names or assets.

## What it does

- **Palette generation with real colour maths.** HSL harmonies (analogous,
  complementary, triadic, split-complementary, monochromatic, chosen by
  tone) around a brand colour's hue/saturation or a tone default. WCAG 2.1
  relative-luminance contrast ratios are computed for every text-bearing
  pair and enforced at AA (4.5:1): failing colours are fixed by adjusting
  lightness, and each fix is reported with before/after ratios. The accent
  colour is decorative and is only guaranteed AA-large (3:1) — the report
  says so per pair.
- **Type scale.** Modular scale (ratio by tone: 1.2–1.333) over a
  density-dependent base size, with font pairing suggestions, line heights
  and weights.
- **Spacing, radius, shadows.** A 4px-grid spacing scale shifted by
  density, radius tokens by tone, and mode-aware shadow tokens.
- **Layout and components.** A layout pattern with written rationale for
  each of 10 product types (dashboard, landing, ecommerce, mobile-app,
  blog, portfolio, saas, admin, documentation, marketing), density and
  audience notes, and a component checklist.
- **Exports.** CSS variables, design-token JSON, a Tailwind config
  snippet, a summary, or a `DESIGN.md` brief an agent can follow.
- **Token audit.** Scores existing token JSON 0–100: contrast failures,
  off-grid/duplicate/jumpy spacing steps, and type-scale breaks.
- **Three interfaces.** CLI, a local web studio, and an MCP stdio server
  (`recommend_design_system`, `audit_tokens`). A `SKILL.md` is included so
  agent runtimes can pick the tool up as a skill.

## Install

```sh
git clone <this-repo> ux-9
cd ux-9
npm test          # 34 tests, no dependencies to install
```

There is nothing to build and nothing to install: the tool runs directly
with Node. To put `ux9` on your PATH, use `npm link` inside the folder.

## Use

Recommend from flags:

```sh
node bin/ux9.js recommend --product dashboard --tone professional \
  --density compact --mode dark --brand '#2563eb'
```

Recommend from a brief file and export a `DESIGN.md`:

```sh
node bin/ux9.js recommend --brief examples/brief.json \
  --format design-md --out DESIGN.md
```

Formats: `summary` (default), `css`, `json`, `tailwind`, `design-md`.

Audit existing tokens (exits non-zero on error-severity issues, so it can
gate CI):

```sh
node bin/ux9.js audit examples/tokens.json            # generated: 100/100
node bin/ux9.js audit examples/tokens-needing-work.json
node bin/ux9.js audit tokens.json --json
```

Local web studio (binds 127.0.0.1 only):

```sh
node bin/ux9.js serve --port 4179
# open http://127.0.0.1:4179/
```

MCP stdio server for agent runtimes:

```sh
node bin/ux9.js mcp
```

Library use:

```js
const { recommend, auditTokens, formatRecommendation } = require('./src');
const rec = recommend({ productType: 'saas', tone: 'friendly', mode: 'dark' });
console.log(formatRecommendation(rec, 'css'));
console.log(auditTokens(JSON.parse(formatRecommendation(rec, 'json'))));
```

## How the palette is built

1. Base hue/saturation come from the brand colour if given (lightness is
   set by mode, so the primary is a mode-appropriate version of the brand
   colour rather than the exact hex), otherwise from the tone.
2. Secondary and accent hues come from the tone's harmony rule; neutrals
   are tinted with the base hue; status colours use fixed semantic hues.
3. Every text pair (`text`, `textMuted`, `onPrimary`, `primary` as link,
   status colours on `background`) is checked and lightness-adjusted until
   it reaches 4.5:1. Fixes are listed in the output.

Across all 2,160 combinations of product type × tone × mode × density ×
six sample brand colours, the worst text-pair ratio is 4.5:1 and the
generated tokens audit at 100/100 with UX-9's own auditor.

## Limits

- Recommendations are rule-based, not a designer. The tool encodes common
  practice (harmonies, modular scales, standard layouts); it cannot judge
  brand fit, imagery, motion, or whether a layout suits your content.
  Treat output as a consistent starting point to review, not a finished
  design.
- Font pairings are name suggestions only; no font files are bundled or
  loaded, and licensing is up to you.
- The audit understands the token shape UX-9 exports plus common variants
  (`colors` alias, arrays, `px`/`rem` strings). Deeply nested or aliased
  token formats (e.g. references like `{color.primary}`) are not resolved.
- The studio was API-tested only (health, recommend, audit endpoints via
  automated tests), not visually browser-tested.
- Contrast enforcement covers the pairs listed above. Colours you combine
  yourself (e.g. accent text on surface) are reported in the table but not
  auto-fixed.

## Development

```sh
npm test
```

Tests cover known WCAG contrast values (black/white = 21:1, `#767676` on
white ≈ 4.54:1), palette determinism, contrast fixing, exports, the
auditor catching planted failures, the CLI, the studio API and the MCP
message handler.

## License

MIT — see [LICENSE](LICENSE).
