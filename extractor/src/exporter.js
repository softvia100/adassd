const fs = require('fs-extra');
const path = require('path');
const logger = require('./logger');

/**
 * Save extracted items to JSON files and compile a final run report
 * @param {Object} data - Contains categories, products, pages, menus, banners, downloads, and stats
 * @param {string} outputDir - Path to write the output files
 */
async function exportData(data, outputDir) {
  try {
    logger.info(`Starting data export to: ${outputDir}`);
    await fs.ensureDir(outputDir);

    const filesToExport = {
      'categories.json': data.categories || [],
      'products.json': data.products || [],
      'pages.json': data.pages || [],
      'menus.json': data.menus || {},
      'banners.json': data.banners || []
    };

    // Write primary data files
    for (const [filename, content] of Object.entries(filesToExport)) {
      const filePath = path.join(outputDir, filename);
      await fs.writeJson(filePath, content, { spaces: 2 });
      logger.success(`Exported: ${filename} (${Array.isArray(content) ? content.length : Object.keys(content).length} items)`);
    }

    // Prepare and write execution stats/report
    const durationMs = data.endTime - data.startTime;
    const durationSec = (durationMs / 1000).toFixed(2);
    
    const imageStats = data.downloads ? {
      total: data.downloads.length,
      success: data.downloads.filter(d => d.success).length,
      failed: data.downloads.filter(d => !d.success).length
    } : { total: 0, success: 0, failed: 0 };

    const report = {
      toolName: "royal-extractor",
      runTimestamp: new Date(data.startTime).toISOString(),
      executionTimeSeconds: parseFloat(durationSec),
      stats: {
        pagesCrawled: data.urlsCrawledCount || 0,
        categoriesExtracted: (data.categories || []).length,
        productsExtracted: (data.products || []).length,
        pagesExtracted: (data.pages || []).length,
        bannersExtracted: (data.banners || []).length,
        menusExtracted: Object.keys(data.menus || {}).length,
        imagesDownloaded: imageStats.success,
        imagesFailed: imageStats.failed
      },
      imageDownloads: data.downloads || []
    };

    const reportPath = path.join(outputDir, 'report.json');
    await fs.writeJson(reportPath, report, { spaces: 2 });
    logger.success(`Exported: report.json (Duration: ${durationSec}s)`);

    return report;
  } catch (err) {
    logger.error('Failed to export extracted data', err.stack);
    throw err;
  }
}

module.exports = {
  exportData
};
