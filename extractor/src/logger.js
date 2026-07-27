const fs = require('fs-extra');
const path = require('path');
const config = require('../config');

// ANSI Colors
const COLORS = {
  reset: '\x1b[0m',
  info: '\x1b[36m', // Cyan
  success: '\x1b[32m', // Green
  warning: '\x1b[33m', // Yellow
  error: '\x1b[31m', // Red
  dim: '\x1b[2m'
};

const logFilePath = path.join(config.outputDir, 'logs', 'extractor.log');

// Ensure log directory exists
try {
  fs.ensureDirSync(path.dirname(logFilePath));
} catch (e) {
  // Safe fallback if outputDir isn't fully ready yet
}

function writeToFile(level, message) {
  try {
    const timestamp = new Date().toISOString();
    const cleanMsg = message.replace(/\x1b\[[0-9;]*m/g, ''); // Strip ANSI codes
    fs.appendFileSync(logFilePath, `[${timestamp}] [${level.toUpperCase()}] ${cleanMsg}\n`);
  } catch (err) {
    console.error('Failed to write log to file:', err.message);
  }
}

const logger = {
  info(msg) {
    const text = `${COLORS.info}[INFO]${COLORS.reset} ${msg}`;
    console.log(text);
    writeToFile('info', msg);
  },

  success(msg) {
    const text = `${COLORS.success}[SUCCESS]${COLORS.reset} ${msg}`;
    console.log(text);
    writeToFile('success', msg);
  },

  warn(msg) {
    const text = `${COLORS.warning}[WARN]${COLORS.reset} ${msg}`;
    console.warn(text);
    writeToFile('warn', msg);
  },

  error(msg, stack = '') {
    const detail = stack ? `\n${COLORS.dim}${stack}${COLORS.reset}` : '';
    const text = `${COLORS.error}[ERROR]${COLORS.reset} ${msg}${detail}`;
    console.error(text);
    writeToFile('error', msg + (stack ? ` - ${stack}` : ''));
  },

  debug(msg) {
    if (process.env.DEBUG) {
      const text = `${COLORS.dim}[DEBUG] ${msg}${COLORS.reset}`;
      console.log(text);
      writeToFile('debug', msg);
    }
  }
};

module.exports = logger;
