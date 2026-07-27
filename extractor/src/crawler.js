const fs = require('fs-extra');
const path = require('path');
const cheerio = require('cheerio');
const pLimit = require('p-limit');
const config = require('../config');
const browser = require('./browser');
const logger = require('./logger');
const { normalizeUrl } = require('./utils');

class Crawler {
  constructor() {
    this.baseUrl = config.baseUrl;
    this.outputDir = config.outputDir;
    this.stateFilePath = path.join(this.outputDir, '.crawler-state.json');
    
    // Maps url -> { type: string, crawled: boolean, failed: boolean }
    this.discoveredUrls = {};
    this.queue = [];
  }

  /**
   * Load previous crawler state if it exists
   */
  async loadState() {
    try {
      if (await fs.pathExists(this.stateFilePath)) {
        logger.info('Found existing crawl state. Resuming...');
        const state = await fs.readJson(this.stateFilePath);
        this.discoveredUrls = state.discoveredUrls || {};
        this.queue = state.queue || [];
        logger.info(`Loaded ${Object.keys(this.discoveredUrls).length} URLs from saved state.`);
        return true;
      }
    } catch (err) {
      logger.warn(`Failed to load crawler state: ${err.message}. Starting fresh.`);
    }
    return false;
  }

  /**
   * Save current crawler state
   */
  async saveState() {
    try {
      await fs.ensureDir(this.outputDir);
      await fs.writeJson(this.stateFilePath, {
        discoveredUrls: this.discoveredUrls,
        queue: this.queue
      }, { spaces: 2 });
    } catch (err) {
      logger.error('Failed to save crawler state', err.stack);
    }
  }

  /**
   * Check if a URL should be crawled (same domain, not excluded, not already crawled)
   * @param {string} urlStr 
   * @returns {boolean}
   */
  shouldCrawl(urlStr) {
    if (!urlStr) return false;
    
    // Normalize first
    const normalized = normalizeUrl(urlStr, this.baseUrl);
    if (!normalized) return false;

    try {
      const parsedUrl = new URL(normalized);
      const parsedBase = new URL(this.baseUrl);

      // Must be same host
      if (parsedUrl.hostname !== parsedBase.hostname) {
        return false;
      }

      // Check exclude patterns
      for (const pattern of config.excludePatterns) {
        if (pattern instanceof RegExp && pattern.test(normalized)) {
          return false;
        }
        if (typeof pattern === 'string' && normalized.includes(pattern)) {
          return false;
        }
      }

      return true;
    } catch (err) {
      return false;
    }
  }

  /**
   * Classify page type based on body classes and URL patterns
   * @param {string} bodyClass 
   * @param {string} pageUrl 
   * @returns {string}
   */
  classifyPage(bodyClass, pageUrl) {
    const classes = bodyClass ? bodyClass.split(/\s+/) : [];
    const urlObj = new URL(pageUrl);

    // 1. Home Page
    if (classes.includes('home') || classes.includes('front-page') || urlObj.pathname === '/') {
      return 'home';
    }

    // 2. Product Page
    if (classes.includes('single-product') || classes.includes('product') || urlObj.pathname.includes('/product/')) {
      return 'product';
    }

    // 3. Product Category
    if (
      classes.includes('tax-product_cat') || 
      classes.some(c => c.startsWith('term-')) || 
      urlObj.pathname.includes('/product-category/')
    ) {
      return 'category';
    }

    // 4. Shop Archive
    if (classes.includes('post-type-archive-product') || urlObj.pathname === '/shop' || urlObj.pathname === '/shop/') {
      return 'shop';
    }

    // 5. Default Page
    if (classes.includes('page') || classes.some(c => c.startsWith('page-template-'))) {
      return 'page';
    }

    return 'page'; // Fallback
  }

  /**
   * Crawl a single page, extract type and inner links
   * @param {string} pageUrl 
   * @param {Page} pageInstance 
   */
  async crawlPage(pageUrl, pageInstance) {
    const normalized = normalizeUrl(pageUrl, this.baseUrl);
    if (!normalized) return;

    logger.info(`Crawling: ${normalized}`);

    try {
      await browser.navigateWithRetry(pageInstance, normalized);
      const html = await pageInstance.content();
      const $ = cheerio.load(html);

      // Extract body classes
      const bodyClass = $('body').attr('class') || '';
      const type = this.classifyPage(bodyClass, normalized);

      // Mark as crawled and record type
      this.discoveredUrls[normalized] = {
        type,
        crawled: true,
        failed: false
      };

      logger.success(`Type detected: ${type.toUpperCase()} for ${normalized}`);

      // Extract links
      const links = [];
      $('a[href]').each((_, element) => {
        const href = $(element).attr('href');
        const resolved = normalizeUrl(href, this.baseUrl);
        if (resolved && this.shouldCrawl(resolved)) {
          links.push(resolved);
        }
      });

      // Add new links to discovered and queue
      for (const link of links) {
        if (!this.discoveredUrls[link]) {
          this.discoveredUrls[link] = {
            type: 'unknown',
            crawled: false,
            failed: false
          };
          this.queue.push(link);
        }
      }

      await this.saveState();
    } catch (err) {
      logger.error(`Error crawling ${normalized}: ${err.message}`);
      this.discoveredUrls[normalized] = {
        type: this.discoveredUrls[normalized]?.type || 'unknown',
        crawled: true, // Mark crawled so we don't retry endlessly
        failed: true
      };
      await this.saveState();
    }
  }

  /**
   * Run the crawl process
   */
  async run() {
    await browser.init();
    const hasState = await this.loadState();

    if (!hasState) {
      const normalizedBase = normalizeUrl(this.baseUrl, this.baseUrl);
      this.discoveredUrls[normalizedBase] = {
        type: 'home',
        crawled: false,
        failed: false
      };
      this.queue.push(normalizedBase);
      await this.saveState();
    }

    const limit = pLimit(config.concurrency.crawl);
    
    while (this.queue.length > 0) {
      // Get batch of URLs up to concurrency limit
      const batchSize = Math.min(config.concurrency.crawl, this.queue.length);
      const batch = this.queue.splice(0, batchSize);
      
      logger.info(`Processing batch of ${batch.length} URLs. Queue remaining: ${this.queue.length}`);

      const pagePromises = batch.map(async (pageUrl) => {
        // Create an isolated page tab for this worker
        const pageInstance = await browser.createPage(true); // true = block media to speed up
        try {
          await this.crawlPage(pageUrl, pageInstance);
        } finally {
          await pageInstance.close();
        }
      });

      await Promise.all(pagePromises);
      await this.saveState();
    }

    logger.success(`Crawl finished. Discovered ${Object.keys(this.discoveredUrls).length} total URLs.`);
    return this.discoveredUrls;
  }
}

module.exports = Crawler;
