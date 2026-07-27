const path = require('path');
const { cleanText, normalizeUrl, generateSlug } = require('./utils');

/**
 * Extracts general page content from static pages
 * @param {CheerioStatic} $ - Cheerio instance of the page
 * @param {string} pageUrl - The URL of the page
 * @param {string} baseUrl - Base URL of the website
 * @returns {Object} - Parsed page content data
 */
function extractPage($, pageUrl, baseUrl) {
  // 1. Title
  let title = '';
  const titleSelectors = ['h1.entry-title', 'h1.page-title', 'h1', 'title'];
  for (const selector of titleSelectors) {
    const text = $(selector).first().text();
    if (text) {
      title = cleanText(text);
      break;
    }
  }

  // 2. Slug
  const slug = generateSlug(title) || path.basename(new URL(pageUrl).pathname);

  // 3. Content Containers
  const contentSelectors = [
    'article',
    '.entry-content',
    '.page-content',
    '#content',
    'main',
    '.post-content',
    '.site-main'
  ];

  let $content = null;
  for (const selector of contentSelectors) {
    const $el = $(selector).first();
    // Make sure container has actual content
    if ($el.length > 0 && cleanText($el.text()).length > 100) {
      $content = $el;
      break;
    }
  }

  // Fallback to body if no content container found
  if (!$content) {
    $content = $('body').first();
  }

  // Extract clean text and HTML
  const contentHtml = $content.html() || '';
  const contentText = cleanText($content.text());

  // 4. Extract Embedded Images
  const embeddedImages = [];
  $content.find('img').each((_, img) => {
    const $img = $(img);
    let src = $img.attr('src') || $img.attr('data-src') || $img.attr('data-lazy-src');
    src = normalizeUrl(src, baseUrl);
    
    if (src) {
      const alt = cleanText($img.attr('alt'));
      const imgTitle = cleanText($img.attr('title'));
      
      // De-duplicate
      if (!embeddedImages.some(existing => existing.src === src)) {
        embeddedImages.push({
          src,
          alt: alt || undefined,
          title: imgTitle || undefined
        });
      }
    }
  });

  // 5. SEO / Metadata
  const seoTitle = cleanText($('title').first().text());
  const seoDescription = cleanText($('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content'));
  const canonicalUrl = normalizeUrl($('link[rel="canonical"]').attr('href'), baseUrl);

  return {
    title,
    slug,
    url: pageUrl,
    contentText,
    contentHtml,
    embeddedImages: embeddedImages.length > 0 ? embeddedImages : undefined,
    seo: {
      title: seoTitle || undefined,
      description: seoDescription || undefined,
      canonicalUrl: canonicalUrl || undefined
    }
  };
}

module.exports = {
  extractPage
};
