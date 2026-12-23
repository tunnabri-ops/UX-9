'use strict';

const { normalizeHex, contrastRatio, round2 } = require('./color');

// Audit an existing design-token JSON object. Accepts the token shape UX-9
// exports ({ color, fontSize, spacing, ... }) and common variants
// ({ colors }, arrays for spacing/fontSize, numbers or "16px" strings).

function parsePx(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const match = value.trim().match(/^(-?\d+(?:\.\d+)?)(px|rem)?$/);
    if (match) {
      const amount = parseFloat(match[1]);
      return match[2] === 'rem' ? amount * 16 : amount;
    }
  }
  return null;
}

function numericEntries(group) {
  if (Array.isArray(group)) {
    return group.map((value, index) => [String(index), parsePx(value)])
      .filter(([, v]) => v !== null);
  }
  if (group && typeof group === 'object') {
    return Object.entries(group)
      .map(([name, value]) => [name, parsePx(value)])
      .filter(([, v]) => v !== null);
  }
  return [];
}

function auditTokens(tokens) {
  if (tokens === null || typeof tokens !== 'object' || Array.isArray(tokens)) {
    throw new Error('Token input must be a JSON object');
  }
  const issues = [];
  const add = (severity, code, message, deduction) => {
    issues.push({ severity, code, message, deduction });
  };

  const colors = tokens.color || tokens.colors || {};
  const validColors = {};
  for (const [name, value] of Object.entries(colors)) {
    const normalized = normalizeHex(typeof value === 'string' ? value : '');
    if (normalized) validColors[name] = normalized;
    else add('warning', 'invalid-color', `color.${name} is not a hex colour: ${JSON.stringify(value)}`, 4);
  }
  if (Object.keys(validColors).length === 0) {
    add('error', 'no-colors', 'No usable hex colours found under color/colors', 25);
  }

  // Contrast: the pairs that carry text in most systems.
  const pairs = [
    ['text', 'background', 4.5],
    ['text', 'surface', 4.5],
    ['textMuted', 'background', 4.5],
    ['textMuted', 'surface', 4.5],
    ['onPrimary', 'primary', 4.5],
    ['primary', 'background', 3],
  ];
  const contrast = [];
  for (const [fg, bg, target] of pairs) {
    if (!validColors[fg] || !validColors[bg]) continue;
    const ratio = round2(contrastRatio(validColors[fg], validColors[bg]));
    contrast.push({ foreground: fg, background: bg, ratio, target, pass: ratio >= target });
    if (ratio < target) {
      add(
        ratio < 3 ? 'error' : 'warning',
        'contrast',
        `${fg} (${validColors[fg]}) on ${bg} (${validColors[bg]}) is ${ratio}:1, below the ${target}:1 target`,
        ratio < 3 ? 15 : 8,
      );
    }
  }
  for (const required of ['primary', 'background', 'text']) {
    if (!validColors[required]) {
      add('warning', 'missing-token', `Missing core colour token: ${required}`, 5);
    }
  }

  // Spacing: steps should sit on a 4px grid, increase monotonically, and
  // avoid near-duplicate steps that signal ad-hoc values.
  const spacing = numericEntries(tokens.spacing)
    .filter(([, v]) => v > 0)
    .sort((a, b) => a[1] - b[1]);
  if (spacing.length === 0) {
    add('warning', 'no-spacing', 'No spacing scale found', 8);
  } else {
    for (const [name, value] of spacing) {
      if (value % 4 !== 0) {
        add('warning', 'spacing-grid', `spacing.${name} = ${value}px is off the 4px grid`, 3);
      }
    }
    for (let i = 1; i < spacing.length; i += 1) {
      const [prevName, prev] = spacing[i - 1];
      const [name, value] = spacing[i];
      if (value === prev) {
        add('warning', 'spacing-duplicate', `spacing.${prevName} and spacing.${name} are both ${value}px`, 3);
      } else if (value - prev < 4 && prev >= 8) {
        add('warning', 'spacing-near-duplicate', `spacing.${prevName} (${prev}px) and spacing.${name} (${value}px) are near-duplicates`, 3);
      }
      if (value / prev > 3) {
        add('warning', 'spacing-jump', `Spacing jumps from ${prev}px to ${value}px (over 3x) with no intermediate step`, 3);
      }
    }
  }

  // Type scale: sizes should increase and follow a roughly constant ratio.
  const fontSizes = numericEntries(tokens.fontSize || tokens.fontSizes)
    .filter(([, v]) => v > 0)
    .sort((a, b) => a[1] - b[1]);
  if (fontSizes.length === 0) {
    add('warning', 'no-type-scale', 'No fontSize scale found', 8);
  } else if (fontSizes.length >= 3) {
    const ratios = [];
    for (let i = 1; i < fontSizes.length; i += 1) {
      ratios.push(fontSizes[i][1] / fontSizes[i - 1][1]);
    }
    const sorted = [...ratios].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    ratios.forEach((ratio, i) => {
      if (Math.abs(ratio - median) / median > 0.35) {
        add(
          'warning',
          'type-scale-break',
          `Type step ${fontSizes[i][0]} (${fontSizes[i][1]}px) -> ${fontSizes[i + 1][0]} (${fontSizes[i + 1][1]}px) ratio ${round2(ratio)} breaks the scale (median ${round2(median)})`,
          5,
        );
      }
    });
    const body = fontSizes.find(([name]) => name === 'base' || name === 'body');
    if (body && body[1] < 14) {
      add('warning', 'type-too-small', `Base font size ${body[1]}px is below the 14px readability floor`, 5);
    }
  }

  const radius = numericEntries(tokens.borderRadius || tokens.radius);
  if (radius.length === 0) {
    add('info', 'no-radius', 'No borderRadius tokens found', 2);
  }

  const totalDeduction = issues.reduce((sum, issue) => sum + issue.deduction, 0);
  const score = Math.max(0, Math.min(100, 100 - totalDeduction));
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';

  return {
    score,
    grade,
    issues: issues.map(({ severity, code, message }) => ({ severity, code, message })),
    contrast,
    checked: {
      colors: Object.keys(validColors).length,
      spacingSteps: spacing.length,
      fontSizes: fontSizes.length,
    },
  };
}

function formatAudit(result) {
  const lines = [`Score: ${result.score}/100 (${result.grade})`];
  if (result.contrast.length) {
    lines.push('Contrast:');
    for (const pair of result.contrast) {
      lines.push(`  ${pair.foreground} on ${pair.background}: ${pair.ratio}:1 (target ${pair.target}:1) ${pair.pass ? 'pass' : 'FAIL'}`);
    }
  }
  if (result.issues.length === 0) {
    lines.push('Issues: none');
  } else {
    lines.push('Issues:');
    for (const issue of result.issues) {
      lines.push(`  [${issue.severity}] ${issue.message}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

module.exports = { auditTokens, formatAudit, parsePx };
