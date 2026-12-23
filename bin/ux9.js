#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { recommend } = require('../src/recommend');
const { auditTokens, formatAudit } = require('../src/audit');
const { formatRecommendation } = require('../src/exporters');
const { serve } = require('../src/server');
const { runStdio } = require('../src/mcp');

const HELP = `UX-9 — deterministic design-system recommender

Usage:
  ux9 recommend [options]     Recommend a design system from a brief
  ux9 audit <tokens.json>     Audit existing design tokens (score 0-100)
  ux9 serve [--port 4179]     Local web studio on 127.0.0.1
  ux9 mcp                     MCP stdio server (recommend/audit tools)
  ux9 --help                  This help

Recommend options:
  --product <type>     dashboard|landing|ecommerce|mobile-app|blog|portfolio|saas|admin|documentation|marketing
  --audience <who>     general|developers|enterprise|consumers|students|creators
  --tone <tone>        professional|playful|bold|minimal|elegant|friendly
  --density <density>  compact|comfortable|spacious
  --mode <mode>        light|dark
  --brand <hex>        Brand colour, e.g. #2563eb
  --brief <file.json>  Read the brief from a JSON file (flags override it)
  --format <format>    summary|css|json|tailwind|design-md (default summary)
  --out <file>         Write output to a file instead of stdout

Audit options:
  --json               Print the audit result as JSON
`;

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) flags[key] = true;
      else { flags[key] = next; i += 1; }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

async function main(argv) {
  const [command, ...rest] = argv;
  const { positional, flags } = parseArgs(rest);

  if (!command || command === '--help' || command === '-h' || command === 'help') {
    process.stdout.write(HELP);
    return;
  }

  if (command === 'recommend') {
    let brief = {};
    if (flags.brief) brief = JSON.parse(fs.readFileSync(flags.brief, 'utf8'));
    if (flags.product) brief.productType = flags.product;
    if (flags.audience) brief.audience = flags.audience;
    if (flags.tone) brief.tone = flags.tone;
    if (flags.density) brief.density = flags.density;
    if (flags.mode) brief.mode = flags.mode;
    if (flags.brand) brief.brandColor = flags.brand;
    const output = formatRecommendation(recommend(brief), flags.format || 'summary');
    if (flags.out) {
      fs.writeFileSync(flags.out, output);
      process.stdout.write(`Wrote ${flags.out}\n`);
    } else {
      process.stdout.write(output);
    }
    return;
  }

  if (command === 'audit') {
    const file = positional[0];
    if (!file) throw new Error('Usage: ux9 audit <tokens.json>');
    const tokens = JSON.parse(fs.readFileSync(file, 'utf8'));
    const result = auditTokens(tokens);
    process.stdout.write(flags.json ? `${JSON.stringify(result, null, 2)}\n` : formatAudit(result));
    if (result.score < 60 || result.issues.some((i) => i.severity === 'error')) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'serve') {
    const port = flags.port ? Number(flags.port) : 4179;
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      throw new Error(`Invalid port: ${flags.port}`);
    }
    const server = await serve({ port });
    const address = server.address();
    process.stdout.write(`UX-9 studio at http://127.0.0.1:${address.port}/ (Ctrl+C to stop)\n`);
    return;
  }

  if (command === 'mcp') {
    runStdio();
    return;
  }

  throw new Error(`Unknown command: ${command}\n\n${HELP}`);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { main, parseArgs, HELP };
