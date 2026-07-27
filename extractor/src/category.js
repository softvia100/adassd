const path = require('path');
const { cleanText, normalizeUrl, generateSlug } = require('./utils');

/**
 * Extracts category details from a WooCommerce category page
 * @param {CheerioStatic} $ - Cheerio instance of the page
 * @param {string} pageUrl - The URL of the category page
 * @param {string} baseUrl - Base URL of the site
 * @returns {Object} - Parsed category data
 */
function extractCategory($, pageUrl, baseUrl) {
  // Extract name
  let name = '';
  const nameSelectors = [
    '.woocommerce-products-header__title',
    '.page-title',
    'h1.entry-title',
    'h1'
  ];
  for (const selector of nameSelectors) {
    const text = $(selector).first().text();
    if (text) {
      name = cleanText(text);
      break;
    }
  }

  // Extract description
  let description = '';
  const descSelectors = [
    '.term-description',
    '.category-description',
    '.woocommerce-products-header .description',
    '.archive-description'
  ];
  for (const selector of descSelectors) {
    const text = $(selector).first().text();
    if (text) {
      description = cleanText(text);
      break;
    }
  }

  // Extract category image / banner
  let imageUrl = null;
  const imageSelectors = [
    '.category-image img',
    '.term-image img',
    '.woocommerce-products-header img',
    '.woocommerce-products-header__image'
  ];
  for (const selector of imageSelectors) {
    const $img = $(selector).first();
    if ($img.length > 0) {
      imageUrl = $img.attr('src') || $img.attr('data-src') || $img.attr('data-lazy-src');
      if (imageUrl) break;
    }
  }

  // Fallback to inline background-image styles in header
  if (!imageUrl) {
    const $header = $('.woocommerce-products-header').first();
    const style = $header.attr('style') || '';
    const bgMatch = style.match(/background-image\s*:\s*url\(\s*['"]?([^'")]*)['"]?\s*\)/i);
    if (bgMatch) {
      imageUrl = bgMatch[1];
    }
  }

  imageUrl = normalizeUrl(imageUrl, baseUrl);

  // Extract Product Count
  let productCount = 0;
  const resultCountText = $('.woocommerce-result-count').first().text();
  if (resultCountText) {
    const cleanCountText = cleanText(resultCountText);
    // Parse formats like: "Showing 1-12 of 24 results" or "Showing all 10 results" or "Showing the single result"
    const ofMatch = cleanCountText.match(/of\s+(\d+)/i);
    const allMatch = cleanCountText.match(/all\s+(\d+)/i);
    const resultsMatch = cleanCountText.match(/(\d+)\s+results/i);

    if (ofMatch) {
      productCount = parseInt(ofMatch[1], 10);
    } else if (allMatch) {
      productCount = parseInt(allMatch[1], 10);
    } else if (resultsMatch) {
      productCount = parseInt(resultsMatch[1], 10);
    } else if (cleanCountText.toLowerCase().includes('single result')) {
      productCount = 1;
    }
  }

  // Fallback product count: count the list items in the products list if count text not found or 0
  if (productCount === 0) {
    productCount = $('ul.products li.product').length;
  }

  // Hierarchy resolving via breadcrumbs
  const breadcrumbs = [];
  const $breadcrumb = $('.woocommerce-breadcrumb');
  if ($breadcrumb.length > 0) {
    $breadcrumb.find('a, span').each((_, el) => {
      const text = cleanText($(el).text());
      if (text) {
        // Skip breadcrumb dividers
        if (['/', '>', '»', '|'].includes(text)) return;
        breadcrumbs.push(text);
      }
    });
  } else {
    // Try building breadcrumb from flat text separators
    const breadcrumbText = cleanText($breadcrumb.text() || $('.breadcrumbs').text());
    if (breadcrumbText) {
      const parts = breadcrumbText.split(/\s*[\/›>»|]\s*/);
      parts.forEach(part => {
        const cleanPart = cleanText(part);
        if (cleanPart) breadcrumbs.push(cleanPart);
      });
    }
  }

  // Resolve parent category
  let parent = null;
  // If the breadcrumb contains more than just Home -> Shop -> Category, the parent is the preceding category
  if (breadcrumbs.length > 0) {
    const currentNameIndex = breadcrumbs.findIndex(item => item.toLowerCase() === name.toLowerCase());
    if (currentNameIndex > 0) {
      parent = breadcrumbs[currentNameIndex - 1];
    } else if (breadcrumbs.length >= 3) {
      // Fallback: if name is not explicitly in breadcrumbs but it is the current page,
      // parent is the last element in breadcrumb list
      parent = breadcrumbs[breadcrumbs.length - 2];
    }
  }

  // Clean parent if it's "Home" or "Shop" (these are site sections, not product categories)
  if (parent && ['home', 'shop', 'store'].includes(parent.toLowerCase())) {
    parent = null;
  }

  const slug = generateSlug(name) || path.basename(new URL(pageUrl).pathname);

  return {
    name,
    slug,
    url: pageUrl,
    description: description || undefined,
    imageUrl: imageUrl || undefined,
    parent: parent || undefined,
    productCount,
    breadcrumbs: breadcrumbs.length > 0 ? breadcrumbs : undefined
  };
}

module.exports = {
  extractCategory
};
