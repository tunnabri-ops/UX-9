'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { recommend } = require('./recommend');
const { auditTokens } = require('./audit');
const { formatRecommendation } = require('./exporters');

const INDEX_HTML = path.join(__dirname, '..', 'public', 'index.html');
const MAX_BODY = 256 * 1024;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        const html = fs.readFileSync(INDEX_HTML, 'utf8');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/health') {
        sendJson(res, 200, { ok: true, name: 'ux-9' });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/recommend') {
        const body = JSON.parse(await readBody(req) || '{}');
        const format = body.format || 'summary';
        const brief = { ...body };
        delete brief.format;
        const rec = recommend(brief);
        sendJson(res, 200, {
          recommendation: rec,
          output: formatRecommendation(rec, format),
          format,
        });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/audit') {
        const body = JSON.parse(await readBody(req) || '{}');
        sendJson(res, 200, { audit: auditTokens(body.tokens || body) });
        return;
      }
      sendJson(res, 404, { error: `Not found: ${req.method} ${url.pathname}` });
    } catch (error) {
      sendJson(res, 400, { error: error.message, errors: error.errors || undefined });
    }
  });
}

function serve({ port = 4179, host = '127.0.0.1' } = {}) {
  const server = createServer();
  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}

module.exports = { createServer, serve };
