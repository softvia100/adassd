const assert = require('assert');
const cheerio = require('cheerio');
const utils = require('./src/utils');
const { extractProduct } = require('./src/product');
const { extractCategory } = require('./src/category');
const { extractMenus } = require('./src/menu');
const { extractBanners } = require('./src/banner');
const { extractPage } = require('./src/page');

console.log('Starting Royal-Extractor Unit Tests...');

// ----------------------------------------------------
// 1. Test Utility Functions
// ----------------------------------------------------
console.log('\n--- Testing src/utils.js ---');

// cleanText
assert.strictEqual(utils.cleanText('  Hello \n\t World!  '), 'Hello World!');
console.log('✓ cleanText works correctly');

// makeFilename
assert.strictEqual(utils.makeFilename('My Awesome Product Name', 'json'), 'my-awesome-product-name.json');
assert.strictEqual(utils.makeFilename('!!!Special***Chars!!!', 'png'), 'special-chars.png');
console.log('✓ makeFilename works correctly');

// uniqueArray
const dupList = [{ id: 1, name: 'a' }, { id: 2, name: 'b' }, { id: 1, name: 'c' }];
const uniqueList = utils.uniqueArray(dupList, 'id');
assert.strictEqual(uniqueList.length, 2);
assert.strictEqual(uniqueList[0].name, 'a');
assert.strictEqual(uniqueList[1].name, 'b');
console.log('✓ uniqueArray works correctly');

// generateSlug
assert.strictEqual(utils.generateSlug('Cool T-Shirt (Blue)'), 'cool-t-shirt-blue');
console.log('✓ generateSlug works correctly');

// normalizeUrl
assert.strictEqual(utils.normalizeUrl('/shop/shirts/', 'https://example.com'), 'https://example.com/shop/shirts/');
assert.strictEqual(utils.normalizeUrl('https://otherdomain.com/abc#tag', 'https://example.com'), 'https://otherdomain.com/abc');
assert.strictEqual(utils.normalizeUrl('javascript:void(0)', 'https://example.com'), null);
console.log('✓ normalizeUrl works correctly');

// validateImage
const dummyJpg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46]);
const dummyPng = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
const dummyTxt = Buffer.from('hello world');
assert.strictEqual(utils.validateImage(dummyJpg), true);
assert.strictEqual(utils.validateImage(dummyPng), true);
assert.strictEqual(utils.validateImage(dummyTxt), false);
console.log('✓ validateImage works correctly');


// ----------------------------------------------------
// 2. Test Product Parser
// ----------------------------------------------------
console.log('\n--- Testing src/product.js ---');

const mockProductHtml = `
  <html>
    <head>
      <title>Mock Product Title - WooCommerce Store</title>
      <meta name="description" content="Best mock product description ever.">
      <link rel="canonical" href="https://example.com/product/mock-product/">
    </head>
    <body class="single-product">
      <div class="woocommerce-breadcrumb">
        <a href="https://example.com">Home</a> &gt; <a href="https://example.com/shop/">Shop</a> &gt; <span>T-Shirts</span>
      </div>
      <div class="product">
        <h1 class="product_title entry-title">Cool T-Shirt</h1>
        <div class="summary">
          <p class="price">
            <del><span class="woocommerce-Price-amount">$30.00</span></del>
            <ins><span class="woocommerce-Price-amount">$25.50</span></ins>
          </p>
          <div class="woocommerce-product-details__short-description">
            <p>This is a short description of the cool t-shirt.</p>
          </div>
          <p class="stock in-stock">10 in stock</p>
          <form class="variations_form" data-product_variations='[
            {
              "variation_id": 401,
              "sku": "ts-blue-s",
              "display_price": 25.50,
              "display_regular_price": 30.00,
              "is_in_stock": true,
              "attributes": { "attribute_pa_color": "blue", "attribute_pa_size": "s" },
              "image_src": "https://example.com/wp-content/uploads/blue-tshirt.jpg"
            }
          ]'>
            <table class="variations">
              <tr>
                <td class="label"><label>Color</label></td>
                <td class="value">
                  <select name="attribute_pa_color">
                    <option value="blue">Blue</option>
                  </select>
                </td>
              </tr>
            </table>
          </form>
          <div class="product_meta">
            <span class="sku_wrapper">SKU: <span class="sku">TS-MOCK</span></span>
            <span class="posted_in">Category: <a href="https://example.com/product-category/tshirts/">T-Shirts</a></span>
          </div>
        </div>

        <div class="woocommerce-product-gallery">
          <div class="woocommerce-product-gallery__wrapper">
            <a href="https://example.com/wp-content/uploads/tshirt-large.jpg">
              <img src="https://example.com/wp-content/uploads/tshirt-thumb.jpg" data-large_image="https://example.com/wp-content/uploads/tshirt-large.jpg" class="wp-post-image" alt="T-Shirt Front">
            </a>
          </div>
        </div>

        <div id="tab-description">
          <h2>Product Description</h2>
          <p>This is the full detailed description of our awesome mock t-shirt. High quality cotton.</p>
        </div>

        <section class="related products">
          <h2>Related products</h2>
          <ul class="products">
            <li class="product">
              <a href="https://example.com/product/another-tshirt/" class="woocommerce-LoopProduct-link">Another Shirt</a>
            </li>
          </ul>
        </section>
      </div>
    </body>
  </html>
`;

const $product = cheerio.load(mockProductHtml);
const productResult = extractProduct($product, 'https://example.com/product/mock-product/', 'https://example.com');

assert.strictEqual(productResult.title, 'Cool T-Shirt');
assert.strictEqual(productResult.slug, 'cool-t-shirt');
assert.strictEqual(productResult.sku, 'TS-MOCK');
assert.strictEqual(productResult.regularPrice, 30.00);
assert.strictEqual(productResult.salePrice, 25.50);
assert.strictEqual(productResult.isOnSale, true);
assert.strictEqual(productResult.currency, '$');
assert.strictEqual(productResult.inStock, true);
assert.strictEqual(productResult.stockQuantity, 10);
assert.strictEqual(productResult.shortDescription, 'This is a short description of the cool t-shirt.');
assert.ok(productResult.descriptionText.includes('High quality cotton'));
assert.deepStrictEqual(productResult.categories, ['T-Shirts']);
assert.strictEqual(productResult.featuredImage, 'https://example.com/wp-content/uploads/tshirt-large.jpg');
assert.ok(productResult.galleryImages.includes('https://example.com/wp-content/uploads/tshirt-large.jpg'));
assert.ok(productResult.relatedProducts.includes('https://example.com/product/another-tshirt/'));
assert.deepStrictEqual(productResult.breadcrumbs, ['Home', 'Shop', 'T-Shirts']);
assert.strictEqual(productResult.variations.length, 1);
assert.strictEqual(productResult.variations[0].sku, 'ts-blue-s');
assert.strictEqual(productResult.variations[0].variationId, 401);
assert.strictEqual(productResult.seo.title, 'Mock Product Title - WooCommerce Store');
console.log('✓ extractProduct parses WooCommerce pages correctly with fallbacks and variations');


// ----------------------------------------------------
// 3. Test Category Parser
// ----------------------------------------------------
console.log('\n--- Testing src/category.js ---');

const mockCategoryHtml = `
  <html>
    <body class="tax-product_cat term-clothing">
      <div class="woocommerce-breadcrumb">
        <a href="https://example.com">Home</a> &gt; <a href="https://example.com/shop/">Shop</a> &gt; <span>Clothing</span>
      </div>
      <header class="woocommerce-products-header">
        <h1 class="woocommerce-products-header__title page-title">Clothing</h1>
        <div class="term-description">
          <p>Beautiful clothes for all seasons.</p>
        </div>
        <img class="woocommerce-products-header__image" src="https://example.com/wp-content/uploads/clothing-banner.jpg">
      </header>
      <p class="woocommerce-result-count">Showing 1–12 of 45 results</p>
      <ul class="products">
        <li class="product">Product 1</li>
      </ul>
    </body>
  </html>
`;

const $cat = cheerio.load(mockCategoryHtml);
const categoryResult = extractCategory($cat, 'https://example.com/product-category/clothing/', 'https://example.com');

assert.strictEqual(categoryResult.name, 'Clothing');
assert.strictEqual(categoryResult.slug, 'clothing');
assert.strictEqual(categoryResult.description, 'Beautiful clothes for all seasons.');
assert.strictEqual(categoryResult.imageUrl, 'https://example.com/wp-content/uploads/clothing-banner.jpg');
assert.strictEqual(categoryResult.productCount, 45);
assert.strictEqual(categoryResult.parent, undefined); // "Shop" is a main page, not parent category
console.log('✓ extractCategory parses taxonomy structure, counts, and images correctly');


// ----------------------------------------------------
// 4. Test Menu Parser
// ----------------------------------------------------
console.log('\n--- Testing src/menu.js ---');

const mockMenuHtml = `
  <html>
    <body>
      <nav id="site-navigation" class="main-navigation">
        <ul class="nav-menu">
          <li><a href="https://example.com/">Home</a></li>
          <li class="menu-item-has-children">
            <a href="https://example.com/shop/">Shop</a>
            <ul class="sub-menu">
              <li><a href="https://example.com/product-category/clothing/">Clothing</a></li>
            </ul>
          </li>
        </ul>
      </nav>
      <footer class="footer-menu">
        <ul>
          <li><a href="https://example.com/privacy/">Privacy Policy</a></li>
        </ul>
      </footer>
    </body>
  </html>
`;

const $menu = cheerio.load(mockMenuHtml);
const menusResult = extractMenus($menu, 'https://example.com');

assert.ok(menusResult.main.length > 0);
assert.strictEqual(menusResult.main[0].items[0].label, 'Home');
assert.strictEqual(menusResult.main[0].items[1].label, 'Shop');
assert.strictEqual(menusResult.main[0].items[1].children[0].label, 'Clothing');
assert.strictEqual(menusResult.main[0].items[1].children[0].url, 'https://example.com/product-category/clothing/');
assert.ok(menusResult.footer.length > 0);
assert.strictEqual(menusResult.footer[0].items[0].label, 'Privacy Policy');
console.log('✓ extractMenus parses hierarchical lists correctly');


// ----------------------------------------------------
// 5. Test Banner Parser
// ----------------------------------------------------
console.log('\n--- Testing src/banner.js ---');

const mockBannerHtml = `
  <html>
    <body>
      <div class="slick-slider hero-slider">
        <div class="slide">
          <img src="https://example.com/wp-content/uploads/slide1.jpg" alt="Summer Promo">
          <h2>Summer Sale Up To 50% Off</h2>
          <p>Get the latest fashion styles now!</p>
          <a class="button cta" href="https://example.com/shop/">Shop Now</a>
        </div>
      </div>
      <div class="promo-banner" style="background-image: url('https://example.com/wp-content/uploads/banner2.jpg')">
        <h3 class="title">New Arrivals</h3>
        <a href="https://example.com/new-in/">View All</a>
      </div>
    </body>
  </html>
`;

const $banner = cheerio.load(mockBannerHtml);
const bannersResult = extractBanners($banner, 'https://example.com');

assert.strictEqual(bannersResult.length, 2);
assert.strictEqual(bannersResult[0].type, 'slide');
assert.strictEqual(bannersResult[0].heading, 'Summer Sale Up To 50% Off');
assert.strictEqual(bannersResult[0].imageUrl, 'https://example.com/wp-content/uploads/slide1.jpg');
assert.strictEqual(bannersResult[0].linkUrl, 'https://example.com/shop/');
assert.strictEqual(bannersResult[0].ctaText, 'Shop Now');

assert.strictEqual(bannersResult[1].type, 'banner');
assert.strictEqual(bannersResult[1].heading, 'New Arrivals');
assert.strictEqual(bannersResult[1].imageUrl, 'https://example.com/wp-content/uploads/banner2.jpg');
assert.strictEqual(bannersResult[1].linkUrl, 'https://example.com/new-in/');
console.log('✓ extractBanners parses sliders and static promos correctly');


// ----------------------------------------------------
// 6. Test Static Page Parser
// ----------------------------------------------------
console.log('\n--- Testing src/page.js ---');

const mockPageHtml = `
  <html>
    <head>
      <title>About Us - WooCommerce Store</title>
    </head>
    <body>
      <article class="page-content">
        <h1 class="entry-title">About Our Company</h1>
        <div class="entry-content">
          <p>We are a mock company delivering quality code. We love programming.</p>
          <img src="https://example.com/wp-content/uploads/office.jpg" alt="Our Office" title="Main Office">
        </div>
      </article>
    </body>
  </html>
`;

const $page = cheerio.load(mockPageHtml);
const pageResult = extractPage($page, 'https://example.com/about/', 'https://example.com');

assert.strictEqual(pageResult.title, 'About Our Company');
assert.strictEqual(pageResult.slug, 'about-our-company');
assert.ok(pageResult.contentText.includes('quality code'));
assert.strictEqual(pageResult.embeddedImages.length, 1);
assert.strictEqual(pageResult.embeddedImages[0].src, 'https://example.com/wp-content/uploads/office.jpg');
assert.strictEqual(pageResult.embeddedImages[0].alt, 'Our Office');
console.log('✓ extractPage parses title, body content, and embeds correctly');

console.log('\n======================================');
console.log('   ALL UNIT TESTS PASSED SUCCESSFULLY! ');
console.log('======================================');
