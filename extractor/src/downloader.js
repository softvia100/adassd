const fs = require('fs-extra');
const path = require('path');
const axios = require('axios');
const crypto = require('crypto');
const pLimit = require('p-limit');
const cliProgress = require('cli-progress');
const config = require('../config');
const logger = require('./logger');
const { validateImage } = require('./utils');

class ImageDownloader {
  constructor() {
    this.outputDir = config.outputDir;
    this.concurrency = config.concurrency.download;
    this.retryCount = config.retryCount;
    this.progressBar = null;
  }

  /**
   * Generates a unique, collision-safe filename from a URL
   * @param {string} imgUrl 
   * @returns {string}
   */
  getFilename(imgUrl) {
    try {
      const parsed = new URL(imgUrl);
      const pathname = parsed.pathname;
      const basename = path.basename(pathname);
      let ext = path.extname(basename).toLowerCase();
      
      // Ensure we have a valid image extension, default to .jpg
      if (!config.images.allowedExtensions.includes(ext)) {
        ext = '.jpg';
      }

      const nameWithoutExt = path.basename(basename, path.extname(basename)) || 'image';
      
      // Create md5 hash of URL to avoid name collisions
      const hash = crypto.createHash('md5').update(imgUrl).digest('hex').substring(0, 8);
      
      // Clean up filename characters
      const cleanName = nameWithoutExt
        .replace(/[^a-z0-9-_]/gi, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

      return `${cleanName}-${hash}${ext}`;
    } catch (err) {
      const fallbackHash = crypto.createHash('md5').update(imgUrl).digest('hex').substring(0, 8);
      return `image-${fallbackHash}.jpg`;
    }
  }

  /**
   * Determine absolute path for an image category
   * @param {string} filename 
   * @param {string} type - subfolder type: 'images', 'gallery', 'banners', 'logo', 'categories'
   */
  getSavePath(filename, type) {
    const subDirName = config.images.subDirs[type] || config.images.subDirs.images;
    return path.join(this.outputDir, subDirName, filename);
  }

  /**
   * Download a single image with support for byte range resuming and validation
   * @param {string} imgUrl 
   * @param {string} type 
   */
  async downloadImage(imgUrl, type) {
    const filename = this.getFilename(imgUrl);
    const savePath = this.getSavePath(filename, type);
    
    // Ensure destination folder exists
    await fs.ensureDir(path.dirname(savePath));

    let attempts = 0;
    
    while (attempts < this.retryCount) {
      attempts++;
      try {
        let localSize = 0;
        let fileExists = await fs.pathExists(savePath);
        
        if (fileExists) {
          const stats = await fs.stat(savePath);
          localSize = stats.size;
        }

        // Get header info first to check total size and range support
        let headers = {
          'User-Agent': config.userAgent
        };
        
        let responseHeaders = null;
        try {
          const headResponse = await axios.head(imgUrl, {
            headers,
            timeout: config.timeout.network
          });
          responseHeaders = headResponse.headers;
        } catch (headErr) {
          // If HEAD request fails, fallback to doing a normal GET without HEAD pre-check
          logger.debug(`HEAD request failed for ${imgUrl}: ${headErr.message}. Trying direct GET.`);
        }

        const totalSize = responseHeaders ? parseInt(responseHeaders['content-length'] || '0', 10) : 0;
        const acceptRanges = responseHeaders ? responseHeaders['accept-ranges'] === 'bytes' : false;

        // If file already exists and matches the total size, validate it
        if (fileExists && localSize > 0 && totalSize > 0 && localSize === totalSize) {
          const buffer = await fs.readFile(savePath);
          if (validateImage(buffer)) {
            logger.debug(`Skipping (already exists and valid): ${filename}`);
            return savePath;
          } else {
            logger.warn(`Existing image file corrupt, redownloading: ${filename}`);
            await fs.remove(savePath);
            localSize = 0;
            fileExists = false;
          }
        }

        // If file is larger than expected (should not happen normally unless file changed), delete and reset
        if (fileExists && localSize > 0 && totalSize > 0 && localSize > totalSize) {
          await fs.remove(savePath);
          localSize = 0;
          fileExists = false;
        }

        // Prepare request
        const requestOptions = {
          responseType: 'stream',
          headers: { ...headers },
          timeout: config.timeout.download
        };

        // Try resuming if range is accepted and file exists partially
        const isResuming = fileExists && localSize > 0 && acceptRanges;
        if (isResuming) {
          requestOptions.headers['Range'] = `bytes=${localSize}-`;
          logger.debug(`Resuming download for ${filename} from byte ${localSize}`);
        }

        const response = await axios.get(imgUrl, requestOptions);
        
        const isPartial = response.status === 206;
        const writeStream = fs.createWriteStream(savePath, {
          flags: isPartial ? 'a' : 'w'
        });

        await new Promise((resolve, reject) => {
          response.data.pipe(writeStream);
          
          let error = null;
          writeStream.on('error', err => {
            error = err;
            writeStream.close();
            reject(err);
          });
          
          writeStream.on('close', () => {
            if (!error) resolve();
          });
        });

        // Post-download validation
        const buffer = await fs.readFile(savePath);
        if (validateImage(buffer)) {
          logger.debug(`Downloaded successfully: ${filename}`);
          return savePath;
        } else {
          // If invalid, delete and retry
          await fs.remove(savePath);
          throw new Error('Downloaded file is not a valid image (validation failed)');
        }

      } catch (err) {
        logger.warn(`Download failed for ${imgUrl} (Attempt ${attempts}/${this.retryCount}): ${err.message}`);
        
        if (attempts >= this.retryCount) {
          logger.error(`Max retries reached. Failed to download image: ${imgUrl}`);
          throw err;
        }
        
        // Wait 1 second before retrying
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }

  /**
   * Bulk download images using concurrency limits
   * @param {Array} imageList - Array of { url: string, type: string }
   */
  async downloadAll(imageList) {
    if (!imageList || imageList.length === 0) {
      logger.info('No images queue to download.');
      return [];
    }

    // Filter out empty or invalid urls
    const list = imageList.filter(item => item.url && typeof item.url === 'string');

    logger.info(`Starting download of ${list.length} images...`);

    // Create overall progress bar
    this.progressBar = new cliProgress.SingleBar({
      format: 'Downloading Images |{bar}| {percentage}% | {value}/{total} Files | Active: {concurrency}',
      hideCursor: true,
      stopOnComplete: true
    }, cliProgress.Presets.shades_classic);

    this.progressBar.start(list.length, 0, { concurrency: this.concurrency });

    const limit = pLimit(this.concurrency);
    const results = [];

    const downloadPromises = list.map(item => {
      return limit(async () => {
        let localPath = null;
        try {
          localPath = await this.downloadImage(item.url, item.type);
        } catch (err) {
          // Keep running, just don't record a path
        } finally {
          this.progressBar.increment();
        }
        return {
          originalUrl: item.url,
          localPath,
          type: item.type,
          success: !!localPath
        };
      });
    });

    const completed = await Promise.all(downloadPromises);
    this.progressBar.stop();

    const succeededCount = completed.filter(r => r.success).length;
    logger.success(`Downloaded ${succeededCount}/${list.length} images successfully.`);
    return completed;
  }
}

module.exports = new ImageDownloader();
