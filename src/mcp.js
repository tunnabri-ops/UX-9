'use strict';

// Minimal MCP stdio server (newline-delimited JSON-RPC 2.0).
// Tools: recommend_design_system, audit_tokens.

const readline = require('node:readline');
const { recommend, PRODUCT_TYPES, AUDIENCES, TONES, DENSITIES, MODES } = require('./recommend');
const { auditTokens } = require('./audit');
const { formatRecommendation } = require('./exporters');

const TOOLS = [
  {
    name: 'recommend_design_system',
    description: 'Recommend a deterministic design system (palette with WCAG-checked contrast, type scale, spacing, layout, components) from a brief. Returns the chosen export format as text.',
    inputSchema: {
      type: 'object',
      properties: {
        productType: { type: 'string', enum: PRODUCT_TYPES },
        audience: { type: 'string', enum: AUDIENCES },
        tone: { type: 'string', enum: TONES },
        density: { type: 'string', enum: DENSITIES },
        mode: { type: 'string', enum: MODES },
        brandColor: { type: 'string', description: 'Optional hex colour, e.g. #2563eb' },
        format: { type: 'string', enum: ['summary', 'css', 'json', 'tailwind', 'design-md'] },
      },
    },
  },
  {
    name: 'audit_tokens',
    description: 'Audit existing design-token JSON for contrast failures, spacing-grid problems and type-scale breaks. Returns a 0-100 score with issues.',
    inputSchema: {
      type: 'object',
      properties: {
        tokens: { type: 'object', description: 'Token object with color/fontSize/spacing groups' },
      },
      required: ['tokens'],
    },
  },
];

function callTool(name, args = {}) {
  if (name === 'recommend_design_system') {
    const { format = 'design-md', ...brief } = args;
    return formatRecommendation(recommend(brief), format);
  }
  if (name === 'audit_tokens') {
    if (!args.tokens) throw new Error('audit_tokens requires a tokens object');
    return JSON.stringify(auditTokens(args.tokens), null, 2);
  }
  throw new Error(`Unknown tool: ${name}`);
}

function handleMessage(message) {
  const { id, method, params } = message || {};
  const isNotification = id === undefined || id === null;
  const reply = (result) => (isNotification ? null : { jsonrpc: '2.0', id, result });
  const fail = (code, text) => (isNotification
    ? null
    : { jsonrpc: '2.0', id, error: { code, message: text } });

  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'ux-9', version: '1.0.0' },
      });
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return null;
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call': {
      try {
        const text = callTool(params?.name, params?.arguments || {});
        return reply({ content: [{ type: 'text', text }], isError: false });
      } catch (error) {
        return reply({ content: [{ type: 'text', text: error.message }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${method}`);
  }
}

function runStdio(input = process.stdin, output = process.stdout) {
  const rl = readline.createInterface({ input });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      output.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      return;
    }
    const response = handleMessage(message);
    if (response) output.write(`${JSON.stringify(response)}\n`);
  });
  return rl;
}

module.exports = { TOOLS, callTool, handleMessage, runStdio };
