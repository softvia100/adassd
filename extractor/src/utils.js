const url = require('url');

/**
 * Clean up text content by collapsing spaces, removing tabs/newlines
 * @param {string} text 
 * @returns {string}
 */
function cleanText(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convert string to a safe, clean file or directory name
 * @param {string} str 
 * @param {string} [ext] - Optional extension to append
 * @returns {string}
 */
function makeFilename(str, ext = '') {
  if (typeof str !== 'string') return 'unnamed';
  
  // Replace unsafe characters with hyphens
  let clean = str
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
    
  if (!clean) clean = 'file';
  
  if (ext) {
    const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
    return `${clean}${cleanExt}`;
  }
  return clean;
}

/**
 * Deduplicate an array of objects based on a key
 * @param {Array} arr 
 * @param {string} key 
 * @returns {Array}
 */
function uniqueArray(arr, key) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  return arr.filter(item => {
    const val = item[key];
    if (seen.has(val)) return false;
    seen.add(val);
    return true;
  });
}

/**
 * Generate a slug from a string (e.g. title)
 * @param {string} text 
 * @returns {string}
 */
function generateSlug(text) {
  if (typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '') // remove non-alphanumeric except space and hyphen
    .replace(/\s+/g, '-') // convert spaces to hyphens
    .replace(/-+/g, '-') // collapse consecutive hyphens
    .replace(/^-|-$/g, ''); // trim hyphens from ends
}

/**
 * Normalize and resolve a URL against baseUrl, stripping hash fragments
 * @param {string} rawUrl 
 * @param {string} baseUrl 
 * @returns {string|null}
 */
function normalizeUrl(rawUrl, baseUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  
  // Skip javascript:, mailto:, tel: links
  if (/^(javascript:|mailto:|tel:|#)/i.test(rawUrl)) {
    return null;
  }
  
  try {
    const resolved = new URL(rawUrl, baseUrl);
    resolved.hash = ''; // Strip hash/anchors
    
    // Return standard href
    return resolved.href;
  } catch (err) {
    return null;
  }
}

/**
 * Validate that a buffer contains standard image headers (JPEG, PNG, GIF, WEBP, SVG)
 * @param {Buffer} buffer 
 * @returns {boolean}
 */
function validateImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return false;
  }
  
  // Magic numbers / headers
  const hex = buffer.toString('hex', 0, 4).toUpperCase();
  
  // JPEG: FF D8 FF
  if (hex.startsWith('FFD8FF')) return true;
  
  // PNG: 89 50 4E 47
  if (hex === '89504E47') return true;
  
  // GIF: 47 49 46 38 (GIF8)
  if (hex === '47494638') return true;
  
  // WEBP: RIFF + WEBP (starts with RIFF, has WEBP later)
  // RIFF is 52 49 46 46
  if (hex === '52494646') {
    if (buffer.length >= 12) {
      const format = buffer.toString('ascii', 8, 12);
      if (format === 'WEBP') return true;
    }
  }
  
  // SVG: starts with XML tag or <svg
  const text = buffer.toString('utf8', 0, Math.min(100, buffer.length)).trim().toLowerCase();
  if (text.startsWith('<svg') || text.startsWith('<?xml') || text.includes('<svg')) {
    return true;
  }
  
  return false;
}

module.exports = {
  cleanText,
  makeFilename,
  uniqueArray,
  generateSlug,
  normalizeUrl,
  validateImage
};
