const path = require('path');
const { cleanText, normalizeUrl, generateSlug } = require('./utils');

/**
 * Highly robust WooCommerce product page parser.
 * Supports multiple fallbacks for prices, gallery, descriptions, attributes, and variations.
 * @param {CheerioStatic} $ - Cheerio instance of the product page
 * @param {string} productUrl - URL of the product page
 * @param {string} baseUrl - Base URL of the website
 * @returns {Object} - Parsed product data
 */
function extractProduct($, productUrl, baseUrl) {
  // 1. Title
  let title = '';
  const titleSelectors = ['.product_title', 'h1.entry-title', 'h1.product-title', 'h1'];
  for (const selector of titleSelectors) {
    const text = $(selector).first().text();
    if (text) {
      title = cleanText(text);
      break;
    }
  }

  // 2. Slug
  const slug = generateSlug(title) || path.basename(new URL(productUrl).pathname);

  // Helper to extract clean numeric price
  const parsePrice = (text) => {
    if (!text) return null;
    const clean = text.replace(/[^0-9.,]/g, '').replace(/,/g, '.');
    // Handle double dots or trailing dots
    const parts = clean.split('.');
    if (parts.length > 2) {
      // Reconstruct: part[0] + '.' + part[1] (assuming format like 1.200.00 -> 1200.00)
      return parseFloat(parts.slice(0, -1).join('') + '.' + parts[parts.length - 1]);
    }
    const val = parseFloat(clean);
    return isNaN(val) ? null : val;
  };

  // 3. Price & Currency
  let regularPrice = null;
  let salePrice = null;
  let isOnSale = false;
  let currency = '';

  const $priceContainer = $('.summary .price').first();
  if ($priceContainer.length > 0) {
    const rawPriceText = $priceContainer.text();
    
    // Check currency symbols
    const currencyMatch = rawPriceText.match(/([\$\£\€\¥]|AED|SAR|INR|USD|EUR|GBP)/i);
    if (currencyMatch) {
      currency = currencyMatch[1];
    }

    // WooCommerce marks sale prices with <del> (original) and <ins> (sale)
    const $del = $priceContainer.find('del').first();
    const $ins = $priceContainer.find('ins').first();

    if ($del.length > 0 && $ins.length > 0) {
      regularPrice = parsePrice($del.text());
      salePrice = parsePrice($ins.text());
      isOnSale = true;
    } else {
      // Not on sale, just single price
      const singlePrice = parsePrice($priceContainer.text());
      regularPrice = singlePrice;
      salePrice = null;
    }
  }

  // Fallback price extraction if container structure differs
  if (regularPrice === null) {
    const $priceAmount = $('.woocommerce-Price-amount').first();
    if ($priceAmount.length > 0) {
      regularPrice = parsePrice($priceAmount.text());
    }
  }

  // 4. SKU
  let sku = null;
  const skuSelectors = ['.sku_wrapper .sku', '.product_meta .sku', '[itemprop="sku"]'];
  for (const selector of skuSelectors) {
    const text = $(selector).first().text();
    if (text) {
      sku = cleanText(text);
      break;
    }
  }

  // 5. Stock Status
  let inStock = true;
  let stockQuantity = null;
  let stockText = '';
  
  const $stock = $('.summary .stock');
  if ($stock.length > 0) {
    stockText = cleanText($stock.first().text());
    if ($stock.hasClass('out-of-stock') || stockText.toLowerCase().includes('out of stock')) {
      inStock = false;
    }
    const qtyMatch = stockText.match(/(\d+)\s+(left|in stock|available)/i);
    if (qtyMatch) {
      stockQuantity = parseInt(qtyMatch[1], 10);
    }
  }

  // 6. Descriptions
  let shortDescription = '';
  const shortDescSelectors = [
    '.woocommerce-product-details__short-description',
    '.summary .description',
    '.summary .short-description',
    '[itemprop="description"]'
  ];
  for (const selector of shortDescSelectors) {
    const html = $(selector).first().html();
    if (html) {
      shortDescription = cleanText($(selector).first().text());
      break;
    }
  }

  let descriptionHtml = '';
  let descriptionText = '';
  const descSelectors = [
    '#tab-descriptionHtml',
    '#tab-description',
    '.woocommerce-Tabs-panel--description',
    '.product-description-content',
    '#tab-details'
  ];
  for (const selector of descSelectors) {
    const $el = $(selector).first();
    if ($el.length > 0) {
      descriptionHtml = $el.html() || '';
      descriptionText = cleanText($el.text());
      break;
    }
  }

  // 7. Categories & Tags
  const categories = [];
  $('.product_meta .posted_in a').each((_, el) => {
    const catName = cleanText($(el).text());
    if (catName) categories.push(catName);
  });

  const tags = [];
  $('.product_meta .tagged_as a').each((_, el) => {
    const tagName = cleanText($(el).text());
    if (tagName) tags.push(tagName);
  });

  // 8. Attributes (Size, Color, Brand, etc.)
  const attributes = {};
  $('.shop_attributes tr').each((_, tr) => {
    const $tr = $(tr);
    const nameText = cleanText($tr.find('th').first().text());
    const valText = cleanText($tr.find('td').first().text());
    if (nameText && valText) {
      // Normalize attribute name, e.g. "Color" or "Size"
      const normalizedName = nameText.replace(/:/g, '').trim();
      attributes[normalizedName] = valText.split(',').map(s => s.trim());
    }
  });

  // 9. Variations
  let variations = [];
  const $variationsForm = $('form.variations_form');
  
  if ($variationsForm.length > 0) {
    const rawVariations = $variationsForm.attr('data-product_variations');
    if (rawVariations) {
      try {
        const parsedVars = JSON.parse(rawVariations);
        if (Array.isArray(parsedVars)) {
          variations = parsedVars.map(v => {
            return {
              variationId: v.variation_id,
              sku: v.sku || null,
              price: v.display_price || null,
              regularPrice: v.display_regular_price || null,
              isInStock: v.is_in_stock ?? true,
              attributes: v.attributes || {},
              imageUrl: normalizeUrl(v.image?.src || v.image_src || null, baseUrl),
              dimensions: v.dimensions || {},
              weight: v.weight_html || v.weight || null
            };
          });
        }
      } catch (err) {
        // Fallback if parsing failed
      }
    }
    
    // If JSON variation data is not available, try to parse dropdown select elements
    if (variations.length === 0) {
      $variationsForm.find('.variations select').each((_, select) => {
        const $select = $(select);
        const nameAttr = $select.attr('name') || '';
        const attrName = nameAttr.replace('attribute_', '').replace('pa_', '').trim();
        const options = [];
        $select.find('option').each((__, option) => {
          const val = $(option).attr('value');
          const text = cleanText($(option).text());
          if (val) {
            options.push({ value: val, label: text });
          }
        });
        if (attrName && options.length > 0) {
          attributes[attrName] = options.map(o => o.label);
        }
      });
    }
  }

  // 10. Gallery & Featured Image
  let featuredImage = null;
  const galleryImages = [];

  // WooCommerce product galleries use specific classes
  const $galleryContainer = $('.woocommerce-product-gallery');
  if ($galleryContainer.length > 0) {
    $galleryContainer.find('.woocommerce-product-gallery__image, img.wp-post-image, .woocommerce-product-gallery__wrapper img').each((_, el) => {
      const $el = $(el);
      // Grab highest resolution image URL
      let imgUrl = $el.attr('data-large_image') || 
                   $el.attr('data-src') || 
                   $el.attr('src') || 
                   $el.find('img').first().attr('src') || 
                   $el.find('a').first().attr('href');
      
      imgUrl = normalizeUrl(imgUrl, baseUrl);
      if (imgUrl && !galleryImages.includes(imgUrl)) {
        galleryImages.push(imgUrl);
      }
    });
  }

  // Fallback general image searches
  if (galleryImages.length === 0) {
    $('.product-images img, #product-slider img').each((_, el) => {
      let imgUrl = $(el).attr('src') || $(el).attr('data-src');
      imgUrl = normalizeUrl(imgUrl, baseUrl);
      if (imgUrl && !galleryImages.includes(imgUrl)) {
        galleryImages.push(imgUrl);
      }
    });
  }

  if (galleryImages.length > 0) {
    featuredImage = galleryImages[0];
  }

  // 11. Related Product Links
  const relatedProducts = [];
  const relatedSelectors = [
    '.related.products ul.products li.product a.woocommerce-LoopProduct-link',
    '.related.products li.product a',
    '.upsells.products a',
    'section.related a'
  ];
  for (const selector of relatedSelectors) {
    $(selector).each((_, el) => {
      const link = normalizeUrl($(el).attr('href'), baseUrl);
      if (link && !relatedProducts.includes(link) && link !== productUrl) {
        relatedProducts.push(link);
      }
    });
  }

  // 12. Breadcrumb
  const breadcrumbs = [];
  $('.woocommerce-breadcrumb a, .woocommerce-breadcrumb span').each((_, el) => {
    const text = cleanText($(el).text());
    if (text && !['/', '>', '»', '|'].includes(text)) {
      breadcrumbs.push(text);
    }
  });

  // 13. SEO
  const seoTitle = cleanText($('title').first().text());
  const seoDescription = cleanText($('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content'));
  const canonicalUrl = normalizeUrl($('link[rel="canonical"]').attr('href'), baseUrl);

  return {
    title,
    slug,
    sku,
    url: productUrl,
    regularPrice,
    salePrice,
    isOnSale,
    currency,
    inStock,
    stockQuantity,
    stockText: stockText || undefined,
    shortDescription: shortDescription || undefined,
    descriptionText: descriptionText || undefined,
    descriptionHtml: descriptionHtml || undefined,
    categories,
    tags,
    attributes: Object.keys(attributes).length > 0 ? attributes : undefined,
    variations: variations.length > 0 ? variations : undefined,
    featuredImage: featuredImage || undefined,
    galleryImages: galleryImages.length > 0 ? galleryImages : undefined,
    relatedProducts: relatedProducts.length > 0 ? relatedProducts : undefined,
    breadcrumbs: breadcrumbs.length > 0 ? breadcrumbs : undefined,
    seo: {
      title: seoTitle || undefined,
      description: seoDescription || undefined,
      canonicalUrl: canonicalUrl || undefined
    }
  };
}

module.exports = {
  extractProduct
};
