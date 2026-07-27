const { cleanText, normalizeUrl } = require('./utils');

/**
 * Extracts individual slide or banner data from a container element
 * @param {CheerioStatic} $ - Cheerio page instance
 * @param {CheerioElement} element - The banner/slide element
 * @param {string} baseUrl - Base URL for normalization
 * @returns {Object|null} - Parsed banner data
 */
function parseBannerElement($, element, baseUrl) {
  const $el = $(element);

  // Find image URL (check src, data-src, background-image)
  let imageUrl = null;
  const $img = $el.find('img').first();
  
  if ($img.length > 0) {
    imageUrl = $img.attr('src') || $img.attr('data-src') || $img.attr('data-lazy-src') || $img.attr('data-srcset');
  }

  // Fallback to background image if no <img> tag found
  if (!imageUrl) {
    const style = $el.attr('style') || '';
    const bgMatch = style.match(/background-image\s*:\s*url\(\s*['"]?([^'")]*)['"]?\s*\)/i);
    if (bgMatch) {
      imageUrl = bgMatch[1];
    }
  }

  imageUrl = normalizeUrl(imageUrl, baseUrl);

  // If we can't find an image, this might not be a visual banner, but we still try to extract
  const altText = $img.length > 0 ? cleanText($img.attr('alt')) : '';

  // Extract Heading / Title
  let heading = '';
  const $headingEl = $el.find('h1, h2, h3, h4, .title, .heading, .banner-title, .slide-title').first();
  if ($headingEl.length > 0) {
    heading = cleanText($headingEl.text());
  }

  // Extract Subtitle / Description
  let description = '';
  const $descEl = $el.find('p, .subtitle, .description, .banner-text, .slide-text').first();
  if ($descEl.length > 0) {
    // Avoid double grabbing heading text
    if ($descEl[0] !== $headingEl[0]) {
      description = cleanText($descEl.text());
    }
  }

  // Extract link and CTA button text
  let linkUrl = null;
  let ctaText = '';

  // Check for any anchor links
  const $links = $el.find('a');
  if ($links.length > 0) {
    // Prefer links that look like buttons, otherwise take the first link
    let $btn = $links.filter('.button, .btn, [class*="button"], [class*="btn"], .cta');
    if ($btn.length === 0) {
      $btn = $links.first();
    } else {
      $btn = $btn.first();
    }

    linkUrl = normalizeUrl($btn.attr('href'), baseUrl);
    ctaText = cleanText($btn.text());

    // If CTA text is empty (e.g. wrapper link), try checking for any button elements
    if (!ctaText) {
      const $buttonEl = $el.find('button, .button, .btn').first();
      if ($buttonEl.length > 0) {
        ctaText = cleanText($buttonEl.text());
      }
    }
  }

  // If no links inside, maybe the whole banner is wrapped in an anchor link
  if (!linkUrl && $el.is('a')) {
    linkUrl = normalizeUrl($el.attr('href'), baseUrl);
  }

  // If we have nothing meaningful, skip
  if (!imageUrl && !heading && !linkUrl) {
    return null;
  }

  return {
    heading: heading || undefined,
    description: description || undefined,
    imageUrl: imageUrl || undefined,
    altText: altText || undefined,
    linkUrl: linkUrl || undefined,
    ctaText: ctaText || undefined
  };
}

/**
 * Scan page for sliders and banner promotions
 * @param {CheerioStatic} $ - Cheerio instance of the page
 * @param {string} baseUrl - Base URL of site
 * @returns {Array} - List of extracted banners
 */
function extractBanners($, baseUrl) {
  const banners = [];

  // Selector definitions
  const sliderSelectors = [
    '.slick-slider',
    '.swiper-container',
    '.swiper',
    '.hero-slider',
    '.owl-carousel',
    '.flexslider',
    '.rev_slider',
    '.slider'
  ];

  const promoSelectors = [
    '.banner',
    '.promo-banner',
    '.wp-block-cover',
    'div[class*="banner"]',
    'section[class*="banner"]',
    'div[class*="promo"]'
  ];

  const visitedElements = new Set();

  // 1. Process Sliders first (they contain slides)
  for (const selector of sliderSelectors) {
    $(selector).each((_, slider) => {
      if (visitedElements.has(slider)) return;
      visitedElements.add(slider);

      // Find slides inside the slider
      const slideSelectors = ['.slick-slide', '.swiper-slide', '.slide', '.item', 'li'];
      let foundSlides = false;

      for (const slideSel of slideSelectors) {
        const $slides = $(slider).find(slideSel);
        if ($slides.length > 0) {
          $slides.each((__, slide) => {
            const data = parseBannerElement($, slide, baseUrl);
            if (data) {
              banners.push({
                type: 'slide',
                sliderSelector: selector,
                ...data
              });
              foundSlides = true;
            }
          });
          if (foundSlides) break;
        }
      }

      // If no nested slides found, try treating slider as a single banner
      if (!foundSlides) {
        const data = parseBannerElement($, slider, baseUrl);
        if (data) {
          banners.push({
            type: 'slider-container',
            sliderSelector: selector,
            ...data
          });
        }
      }
    });
  }

  // 2. Process Static Banners
  for (const selector of promoSelectors) {
    $(selector).each((_, promo) => {
      // Avoid duplication with slider content
      let parentIsSlider = false;
      for (const sliderSel of sliderSelectors) {
        if ($(promo).closest(sliderSel).length > 0) {
          parentIsSlider = true;
          break;
        }
      }
      if (parentIsSlider || visitedElements.has(promo)) return;
      visitedElements.add(promo);

      const data = parseBannerElement($, promo, baseUrl);
      if (data) {
        banners.push({
          type: 'banner',
          selector,
          ...data
        });
      }
    });
  }

  // Filter out duplicates (based on image + heading + link combinations)
  const seenCombos = new Set();
  return banners.filter(banner => {
    const comboKey = `${banner.imageUrl || ''}|${banner.heading || ''}|${banner.linkUrl || ''}`;
    if (seenCombos.has(comboKey)) return false;
    seenCombos.add(comboKey);
    return true;
  });
}

module.exports = {
  extractBanners,
  parseBannerElement
};
