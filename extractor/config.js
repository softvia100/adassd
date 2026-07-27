/**
 * Configuration for the WooCommerce Website Extraction Tool
 */
const path = require('path');

module.exports = {
  // Target website to extract
  baseUrl: process.env.EXTRACTOR_BASE_URL || 'https://royalfurniture-eg.com',

  // Directory where all extracted data and images will be saved
  outputDir: process.env.EXTRACTOR_OUTPUT_DIR || path.join(__dirname, 'output'),

  // Concurrency limits for crawling, scraping, and downloading
  concurrency: {
    crawl: parseInt(process.env.EXTRACTOR_CONCURRENCY_CRAWL || '5', 10),
    scrape: parseInt(process.env.EXTRACTOR_CONCURRENCY_SCRAPE || '3', 10),
    download: parseInt(process.env.EXTRACTOR_CONCURRENCY_DOWNLOAD || '8', 10)
  },

  // Timeouts in milliseconds
  timeout: {
    pageLoad: 30000,
    network: 15000,
    download: 60000
  },

  // Retries for network operations and downloads
  retryCount: 3,

  // User-Agent string to use for requests
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',

  // Regular expressions/substrings of URLs to exclude from crawling
  excludePatterns: [
    /\/cart\/?/,
    /\/checkout\/?/,
    /\/my-account\/?/,
    /\/wp-admin\/?/,
    /\/wp-login\.php/,
    /\?add-to-cart=/,
    /\?remove_item=/,
    /logout/,
    /\/xmlrpc\.php/,
    /\.pdf$/i,
    /\.zip$/i,
    /\.gz$/i,
    /\.tar$/i,
    // Exclude image files from page crawling
    /\.(jpg|jpeg|png|webp|gif|svg|ico)$/i,
    // Exclude WooCommerce shop filter permutations to prevent infinite crawl loops
    /\?filter_/i,
    /\?orderby=/i,
    /\?per_page=/i,
    /\?shop_view=/i,
    /\?query_type_/i,
    /\?rating_filter=/i,
    /\?min_price=/i,
    /\?max_price=/i
  ],

  // Image configurations
  images: {
    // Save directory names relative to outputDir
    subDirs: {
      images: 'images',
      gallery: 'gallery',
      banners: 'banners',
      logo: 'logo',
      categories: 'categories'
    },
    // Allowed image formats
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg']
  }
};
