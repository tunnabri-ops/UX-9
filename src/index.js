'use strict';

const color = require('./color');
const { recommend, validateBrief } = require('./recommend');
const { auditTokens, formatAudit } = require('./audit');
const exporters = require('./exporters');

module.exports = {
  recommend,
  validateBrief,
  auditTokens,
  formatAudit,
  formatRecommendation: exporters.formatRecommendation,
  toTokens: exporters.toTokens,
  contrastRatio: color.contrastRatio,
  fixContrast: color.fixContrast,
  normalizeHex: color.normalizeHex,
};
