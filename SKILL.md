---
name: ux-9
description: Recommend a deterministic design system (WCAG-checked palette, type scale, spacing, layout, components) from a brief, export tokens as CSS/JSON/Tailwind/DESIGN.md, or audit existing design tokens. Use before building UI so colours, sizes and spacing come from checked tokens instead of guesses.
---

# UX-9 design-system recommender

Use this skill when starting a UI, restyling one, or reviewing design
tokens. It produces consistent, contrast-checked tokens; it does not
replace design judgement.

## Recommend a design system

```sh
node bin/ux9.js recommend \
  --product dashboard|landing|ecommerce|mobile-app|blog|portfolio|saas|admin|documentation|marketing \
  --audience general|developers|enterprise|consumers|students|creators \
  --tone professional|playful|bold|minimal|elegant|friendly \
  --density compact|comfortable|spacious \
  --mode light|dark \
  --brand '#2563eb' \
  --format summary|css|json|tailwind|design-md
```

All flags are optional; defaults are saas/general/professional/
comfortable/light with no brand colour. A brief JSON file works too:
`--brief brief.json` (flags override file values).

Workflow:

1. Pick the brief from the user's request; ask only if product type or
   mode is genuinely unclear.
2. Generate `--format design-md` and save it as `DESIGN.md` in the
   project. Follow its tokens exactly while building UI — do not invent
   colours, sizes or spacing values.
3. Report any contrast fixes the tool applied (it lists before/after
   ratios), especially when a brand colour had to move for AA.
4. The accent colour is decorative (AA-large only). Never use it for body
   text.

## Audit existing tokens

```sh
node bin/ux9.js audit tokens.json        # human-readable, CI-friendly exit code
node bin/ux9.js audit tokens.json --json # machine-readable
```

Fix error-severity issues first (contrast below 3:1), then warnings
(off-grid spacing, type-scale breaks). Re-run until the score stops
improving; do not hand-edit generated tokens without re-auditing.

## MCP

`node bin/ux9.js mcp` starts a stdio MCP server with two tools:
`recommend_design_system` (brief fields plus `format`, default
`design-md`) and `audit_tokens` (`{ tokens }`).

## Limits

Rule-based recommendations, not a designer. Font names are suggestions
only. The audit does not resolve token aliases/references.
