# Changelog

## 1.0.0 — 2026-12-23

Initial release.

- Deterministic design-system recommendation from a validated brief
  (product type, audience, tone, density, mode, optional brand colour).
- HSL harmony palettes with WCAG 2.1 contrast computed and enforced at AA
  for text pairs; lightness fixes reported with before/after ratios.
- Modular type scale, 4px-grid spacing scale, radius and shadow tokens,
  layout pattern with rationale, and per-product component checklists.
- Exports: summary, CSS variables, token JSON, Tailwind config snippet,
  and a `DESIGN.md` agent brief.
- Token audit with 0–100 score: contrast failures, spacing-grid problems,
  type-scale breaks.
- CLI (`recommend`, `audit`, `serve`, `mcp`), local web studio on
  127.0.0.1, MCP stdio server, and `SKILL.md`.
- Zero dependencies; Node.js 18+.
