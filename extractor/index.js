const path = require('path');
const fs = require('fs-extra');
const pLimit = require('p-limit');
const cheerio = require('cheerio');
const config = require('./config');
const logger = require('./src/logger');
const browser = require('./src/browser');
const Crawler = require('./src/crawler');
const { extractMenus } = require('./src/menu');
const { extractBanners } = require('./src/banner');
const { extractCategory } = require('./src/category');
const { extractProduct } = require('./src/product');
const { extractPage } = require('./src/page');
const downloader = require('./src/downloader');
const { exportData } = require('./src/exporter');
const { normalizeUrl } = require('./src/utils');

async function main() {
  const startTime = Date.now();
  logger.info('==================================================');
  logger.info('   WOOCOMMERCE WEBSITE EXTRACTION TOOL STARTED     ');
  logger.info('==================================================');
  logger.info(`Target URL: ${config.baseUrl}`);
  logger.info(`Output Directory: ${config.outputDir}`);

  // Create output directory structure
  await fs.ensureDir(config.outputDir);

  let crawlerResults = {};
  
  try {
    // 1. Crawler Phase
    logger.info('--- STAGE 1: CRAWLING WEBSITE STRUCTURE ---');
    const crawler = new Crawler();
    crawlerResults = await crawler.run();
  } catch (err) {
    logger.error('Fatal error during crawl stage', err.stack);
    await browser.close();
    process.exit(1);
  }

  // Group crawled URLs by category
  const categoriesToScrape = [];
  const productsToScrape = [];
  const pagesToScrape = [];
  let homeUrl = null;

  for (const [url, info] of Object.entries(crawlerResults)) {
    if (info.failed) continue;
    
    switch (info.type) {
      case 'home':
        homeUrl = url;
        break;
      case 'category':
        categoriesToScrape.push(url);
        break;
      case 'product':
        productsToScrape.push(url);
        break;
      case 'page':
      case 'shop': // Treat shop page as static page / list container
        pagesToScrape.push(url);
        break;
    }
  }

  // If no explicit homepage detected, fallback to first crawled url or config base url
  if (!homeUrl) {
    homeUrl = Object.keys(crawlerResults)[0] || config.baseUrl;
  }

  logger.info(`Discovered:`);
  logger.info(`- Categories: ${categoriesToScrape.length}`);
  logger.info(`- Products: ${productsToScrape.length}`);
  logger.info(`- Pages: ${pagesToScrape.length}`);

  // Scraped Data Arrays
  let menus = {};
  let banners = [];
  const categoriesData = [];
  const productsData = [];
  const pagesData = [];
  const imagesQueue = []; // Holds objects: { url, type }

  try {
    logger.info('--- STAGE 2: EXTRACTING GLOBAL ELEMENTS (MENUS, BANNERS, LOGO) ---');
    const mainPage = await browser.createPage(false); // Do not block media here to capture banners/logo
    try {
      logger.info(`Loading home/index page: ${homeUrl}`);
      await browser.navigateWithRetry(mainPage, homeUrl);
      const html = await mainPage.content();
      const $ = cheerio.load(html);

      // Extract menus
      menus = extractMenus($, config.baseUrl);
      logger.success('Global menus extracted.');

      // Extract banners
      banners = extractBanners($, config.baseUrl);
      logger.success(`Extracted ${banners.length} promotion banners.`);

      // Add banner images to download queue
      banners.forEach(b => {
        if (b.imageUrl) imagesQueue.push({ url: b.imageUrl, type: 'banners' });
      });

      // Extract logo
      const logoImg = $('img.custom-logo, img[class*="logo"], img[id*="logo"], a.navbar-brand img, .site-logo img').first();
      if (logoImg.length > 0) {
        let logoUrl = logoImg.attr('src') || logoImg.attr('data-src') || logoImg.attr('data-lazy-src');
        logoUrl = normalizeUrl(logoUrl, config.baseUrl);
        if (logoUrl) {
          logger.info(`Detected Site Logo: ${logoUrl}`);
          imagesQueue.push({ url: logoUrl, type: 'logo' });
        }
      }
    } catch (err) {
      logger.error('Failed to extract global elements', err.stack);
    } finally {
      await mainPage.close();
    }

    // 2. Scrape Product Categories
    if (categoriesToScrape.length > 0) {
      logger.info('--- STAGE 3: SCRAPING PRODUCT CATEGORIES ---');
      const scrapeLimit = pLimit(config.concurrency.scrape);
      const categoryPromises = categoriesToScrape.map(url => {
        return scrapeLimit(async () => {
          const page = await browser.createPage(true); // block media for faster scraping
          try {
            await browser.navigateWithRetry(page, url);
            const html = await page.content();
            const $ = cheerio.load(html);
            const categoryObj = extractCategory($, url, config.baseUrl);
            categoriesData.push(categoryObj);
            
            // Queue category images for download
            if (categoryObj.imageUrl) {
              imagesQueue.push({ url: categoryObj.imageUrl, type: 'categories' });
            }
          } catch (err) {
            logger.error(`Failed to scrape category ${url}: ${err.message}`);
          } finally {
            await page.close();
          }
        });
      });
      await Promise.all(categoryPromises);
      logger.success(`Scraped ${categoriesData.length}/${categoriesToScrape.length} categories.`);
    }

    // 3. Scrape Products
    if (productsToScrape.length > 0) {
      logger.info('--- STAGE 4: SCRAPING WOOCOMMERCE PRODUCTS ---');
      const scrapeLimit = pLimit(config.concurrency.scrape);
      const productPromises = productsToScrape.map(url => {
        return scrapeLimit(async () => {
          const page = await browser.createPage(true); // block media
          try {
            await browser.navigateWithRetry(page, url);
            const html = await page.content();
            const $ = cheerio.load(html);
            const productObj = extractProduct($, url, config.baseUrl);
            productsData.push(productObj);
            
            // Queue product images for download
            if (productObj.featuredImage) {
              imagesQueue.push({ url: productObj.featuredImage, type: 'images' });
            }
            if (productObj.galleryImages) {
              productObj.galleryImages.forEach(img => {
                imagesQueue.push({ url: img, type: 'gallery' });
              });
            }
            if (productObj.variations) {
              productObj.variations.forEach(v => {
                if (v.imageUrl) {
                  imagesQueue.push({ url: v.imageUrl, type: 'gallery' });
                }
              });
            }
          } catch (err) {
            logger.error(`Failed to scrape product ${url}: ${err.message}`);
          } finally {
            await page.close();
          }
        });
      });
      await Promise.all(productPromises);
      logger.success(`Scraped ${productsData.length}/${productsToScrape.length} products.`);
    }

    // 4. Scrape Static Pages
    if (pagesToScrape.length > 0) {
      logger.info('--- STAGE 5: SCRAPING STATIC PAGES ---');
      const scrapeLimit = pLimit(config.concurrency.scrape);
      const pagePromises = pagesToScrape.map(url => {
        return scrapeLimit(async () => {
          const page = await browser.createPage(true);
          try {
            await browser.navigateWithRetry(page, url);
            const html = await page.content();
            const $ = cheerio.load(html);
            const pageObj = extractPage($, url, config.baseUrl);
            pagesData.push(pageObj);
            
            // Queue embedded page images
            if (pageObj.embeddedImages) {
              pageObj.embeddedImages.forEach(img => {
                imagesQueue.push({ url: img.src, type: 'images' });
              });
            }
          } catch (err) {
            logger.error(`Failed to scrape static page ${url}: ${err.message}`);
          } finally {
            await page.close();
          }
        });
      });
      await Promise.all(pagePromises);
      logger.success(`Scraped ${pagesData.length}/${pagesToScrape.length} static pages.`);
    }

    // De-duplicate images queue
    const uniqueImagesQueue = [];
    const seenImageUrls = new Set();
    imagesQueue.forEach(item => {
      if (item.url && !seenImageUrls.has(item.url)) {
        seenImageUrls.add(item.url);
        uniqueImagesQueue.push(item);
      }
    });

    // 5. Download Images Phase
    logger.info('--- STAGE 6: DOWNLOADING RESOURCE IMAGES ---');
    let downloadResults = [];
    if (uniqueImagesQueue.length > 0) {
      downloadResults = await downloader.downloadAll(uniqueImagesQueue);
    } else {
      logger.info('No images discovered for download.');
    }

    // 6. Export Results
    logger.info('--- STAGE 7: EXPORTING DATA TO JSON ---');
    const urlsCrawledCount = Object.keys(crawlerResults).length;
    const endTime = Date.now();

    await exportData({
      categories: categoriesData,
      products: productsData,
      pages: pagesData,
      menus,
      banners,
      downloads: downloadResults,
      urlsCrawledCount,
      startTime,
      endTime
    }, config.outputDir);

  } catch (err) {
    logger.error('Fatal error during execution', err.stack);
  } finally {
    // 7. Cleanup
    logger.info('Cleaning up resources...');
    await browser.close();
    
    // Delete temporary crawler state on successful run
    try {
      const stateFilePath = path.join(config.outputDir, '.crawler-state.json');
      if (await fs.pathExists(stateFilePath)) {
        await fs.remove(stateFilePath);
      }
    } catch (e) {}

    const totalDurationSec = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.success(`Extraction process completed successfully in ${totalDurationSec}s.`);
    logger.info('==================================================');
  }
}

// Execute main script
if (require.main === module) {
  main();
}
