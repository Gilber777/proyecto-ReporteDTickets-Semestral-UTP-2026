'use strict';

const LEVEL_PRIORITY = Object.freeze({
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
});

const SENSITIVE_KEY_PATTERN =
  /password|passwd|pwd|secret|cookie|authorization|token|csrf|api[_-]?key|session[_-]?id|dtickets\.sid|connect\.sid|^(sid|sess|session)$/i;

const SENSITIVE_STRING_PATTERNS = Object.freeze([
  {
    pattern: /([?&](?:token|password|passwd|pwd|secret|api[_-]?key|apikey|session|session[_-]?id|sid|csrf)=)[^&#\s]*/gi,
    replacement: '$1[REDACTED]'
  },
  {
    pattern: /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi,
    replacement: '$1 [REDACTED]'
  },
  {
    pattern: /\b((?:password|passwd|pwd|secret|token|api[_-]?key|apikey|cookie|set-cookie|authorization|csrf[_-]?token)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}]+)/gi,
    replacement: '$1[REDACTED]'
  }
]);

function sanitizeString(value) {
  let sanitized = value;
  for (const { pattern, replacement } of SENSITIVE_STRING_PATTERNS) {
    sanitized = sanitized.replace(pattern, replacement);
  }
  return sanitized;
}

function sanitizeValue(value, seen = new WeakSet()) {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value === 'string') {
    return sanitizeString(value);
  }

  if (Buffer.isBuffer(value)) {
    return '[Buffer]';
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeString(String(value.message || ''))
    };
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, seen));
  }

  if (value instanceof Map) {
    const mapObject = {};
    for (const [k, v] of value.entries()) {
      const key = String(k);
      mapObject[key] = SENSITIVE_KEY_PATTERN.test(key) ? '[REDACTED]' : sanitizeValue(v, seen);
    }
    return mapObject;
  }

  if (value instanceof Set) {
    return Array.from(value, (item) => sanitizeValue(item, seen));
  }

  const sanitized = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = sanitizeValue(entry, seen);
    }
  }
  return sanitized;
}

function safeJsonStringify(value) {
  return JSON.stringify(value, (_key, entry) => (typeof entry === 'bigint' ? entry.toString() : entry));
}

function createLogger(options = {}) {
  const minLevel = options.level || 'info';
  const minPriority = LEVEL_PRIORITY[minLevel] ?? LEVEL_PRIORITY.info;
  const stdout = options.stdout || process.stdout;
  const stderr = options.stderr || process.stderr;

  function write(level, message, meta = {}) {
    const priority = LEVEL_PRIORITY[level] ?? LEVEL_PRIORITY.info;
    if (priority < minPriority) {
      return;
    }

    const safeMeta = meta && typeof meta === 'object' && !Array.isArray(meta)
      ? sanitizeValue(meta)
      : {};

    // Los campos reservados van al final para impedir que meta los sobrescriba.
    const record = {
      ...safeMeta,
      timestamp: new Date().toISOString(),
      level,
      message: sanitizeString(String(message))
    };

    const line = `${safeJsonStringify(record)}\n`;
    const stream = level === 'error' || level === 'warn' ? stderr : stdout;
    stream.write(line);
  }

  return Object.freeze({
    debug: (message, meta) => write('debug', message, meta),
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta)
  });
}

module.exports = {
  createLogger,
  sanitizeValue,
  sanitizeString,
  safeJsonStringify
};
