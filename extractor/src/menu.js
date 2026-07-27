const { cleanText, normalizeUrl } = require('./utils');

/**
 * Parses menu hierarchy from a given jQuery/Cheerio element
 * @param {Cheerio} $ - Cheerio page object
 * @param {CheerioElement} container - The container element holding the menu
 * @param {string} baseUrl - Base URL for normalization
 * @returns {Array} - Extracted menu items
 */
function parseMenuHierarchy($, container, baseUrl) {
  const items = [];

  // Look for direct child list items, or general decendant items if not standard
  // Find top level LIs. In WordPress, menus are normally inside <ul>
  const $ul = $(container).is('ul') ? $(container) : $(container).find('> ul, > div > ul');
  const $lis = $ul.length ? $ul.find('> li') : $(container).find('> li');

  $lis.each((_, li) => {
    const $li = $(li);
    const $a = $li.find('> a').first();
    
    if ($a.length === 0) return;

    const label = cleanText($a.text());
    const rawUrl = $a.attr('href');
    const url = normalizeUrl(rawUrl, baseUrl);

    // Recursively parse submenu if any
    const $subMenu = $li.find('> ul, > .sub-menu, > .dropdown-menu').first();
    const children = $subMenu.length ? parseMenuHierarchy($, $subMenu, baseUrl) : [];

    items.push({
      label,
      url,
      children: children.length > 0 ? children : undefined
    });
  });

  // Fallback for non-standard menus (e.g. flat list of links)
  if (items.length === 0) {
    $(container).find('a').each((_, a) => {
      const $a = $(a);
      const label = cleanText($a.text());
      const rawUrl = $a.attr('href');
      const url = normalizeUrl(rawUrl, baseUrl);
      if (label && url) {
        items.push({ label, url });
      }
    });
  }

  return items;
}

/**
 * Extracts menus from a page
 * @param {CheerioStatic} $ - Cheerio static instance of a page
 * @param {string} baseUrl - Base URL to normalize links
 * @returns {Object} - Extracted menus categorized by type
 */
function extractMenus($, baseUrl) {
  const menus = {};

  // Selectors mapping
  const menuSelectors = {
    main: [
      '.nav-menu',
      '#site-navigation',
      '.main-navigation',
      'header nav',
      '.header-menu',
      '#main-menu',
      '.menu-main-container',
      '.mega-menu'
    ],
    footer: [
      '.footer-navigation',
      'footer nav',
      '.footer-menu',
      '#footer-menu',
      '.footer-links'
    ],
    mobile: [
      '.mobile-menu',
      '.mobile-navigation',
      '#mobile-menu'
    ],
    sidebar: [
      '.sidebar-menu',
      '.widget_nav_menu nav',
      '.widget_nav_menu ul',
      '.vertical-menu'
    ]
  };

  for (const [type, selectors] of Object.entries(menuSelectors)) {
    menus[type] = [];
    
    for (const selector of selectors) {
      const $elements = $(selector);
      if ($elements.length > 0) {
        $elements.each((index, elem) => {
          const items = parseMenuHierarchy($, elem, baseUrl);
          if (items.length > 0) {
            menus[type].push({
              selector,
              index,
              items
            });
          }
        });
        
        // Break early if we found matching menu elements for this category
        if (menus[type].length > 0) {
          break;
        }
      }
    }
  }

  return menus;
}

module.exports = {
  extractMenus,
  parseMenuHierarchy
};
