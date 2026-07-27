const { chromium } = require('playwright');
const logger = require('./logger');
const config = require('../config');

class BrowserManager {
  constructor() {
    this.browser = null;
    this.context = null;
  }

  /**
   * Launch chromium browser and set up context
   */
  async init() {
    if (this.browser) return;

    logger.info('Launching Chromium browser...');
    try {
      this.browser = await chromium.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--disable-gpu'
        ]
      });

      this.context = await this.browser.newContext({
        userAgent: config.userAgent,
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        bypassCSP: true,
        ignoreHTTPSErrors: true
      });

      logger.success('Browser initialized successfully.');
    } catch (err) {
      logger.error('Failed to initialize Playwright browser', err.stack);
      throw err;
    }
  }

  /**
   * Create a new page with route blocking if specified
   * @param {boolean} blockMedia - Block images, stylesheets, fonts for performance
   */
  async createPage(blockMedia = false) {
    await this.init();
    const page = await this.context.newPage();

    // Configure default timeouts
    page.setDefaultTimeout(config.timeout.pageLoad);
    page.setDefaultNavigationTimeout(config.timeout.pageLoad);

    if (blockMedia) {
      await page.route('**/*', (route) => {
        const type = route.request().resourceType();
        if (['image', 'media', 'font', 'stylesheet'].includes(type)) {
          route.abort();
        } else {
          route.continue();
        }
      });
    }

    return page;
  }

  /**
   * Safe navigate wrapper with retries
   * @param {Page} page 
   * @param {string} url 
   * @param {Object} [options] 
   */
  async navigateWithRetry(page, url, options = {}) {
    let attempts = 0;
    const maxAttempts = config.retryCount || 3;

    while (attempts < maxAttempts) {
      try {
        attempts++;
        logger.debug(`Navigating to ${url} (Attempt ${attempts}/${maxAttempts})`);
        
        const response = await page.goto(url, {
          waitUntil: 'domcontentloaded',
          timeout: config.timeout.pageLoad,
          ...options
        });

        if (!response) {
          throw new Error('No response received from page.');
        }

        const status = response.status();
        if (status >= 400) {
          throw new Error(`HTTP status code ${status}`);
        }

        return response;
      } catch (err) {
        logger.warn(`Navigation to ${url} failed on attempt ${attempts}: ${err.message}`);
        if (attempts >= maxAttempts) {
          logger.error(`Max navigation attempts reached for ${url}`);
          throw err;
        }
        // Small delay before retry
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
  }

  /**
   * Close browser and clean up
   */
  async close() {
    try {
      if (this.context) {
        await this.context.close();
        this.context = null;
      }
      if (this.browser) {
        await this.browser.close();
        this.browser = null;
      }
      logger.info('Browser closed.');
    } catch (err) {
      logger.error('Error closing browser', err.stack);
    }
  }
}

module.exports = new BrowserManager();
