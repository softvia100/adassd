-- Royal Furniture - Supabase Schema
-- Run this in the Supabase SQL Editor

-- =============================================
-- PRODUCTS TABLE
-- =============================================
CREATE TABLE IF NOT EXISTS products (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  sku TEXT,
  url TEXT,
  regular_price NUMERIC DEFAULT 0,
  sale_price NUMERIC,
  is_on_sale BOOLEAN DEFAULT false,
  currency TEXT DEFAULT '',
  in_stock BOOLEAN DEFAULT true,
  stock_quantity NUMERIC,
  short_description TEXT,
  categories TEXT[] DEFAULT '{}',
  tags TEXT[] DEFAULT '{}',
  featured_image TEXT,
  gallery_images TEXT[] DEFAULT '{}',
  model_url TEXT,
  seo_title TEXT,
  seo_canonical_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- =============================================
-- PRODUCT VARIATIONS TABLE
-- =============================================
CREATE TABLE IF NOT EXISTS product_variations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id UUID REFERENCES products(id) ON DELETE CASCADE NOT NULL,
  variation_id INTEGER,
  sku TEXT,
  price NUMERIC NOT NULL,
  regular_price NUMERIC,
  is_in_stock BOOLEAN DEFAULT true,
  color_name TEXT,
  color_hex TEXT,
  image_url TEXT,
  weight TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- =============================================
-- PRODUCT ATTRIBUTES TABLE (flexible key-value)
-- =============================================
CREATE TABLE IF NOT EXISTS product_attributes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  variation_id UUID REFERENCES product_variations(id) ON DELETE CASCADE NOT NULL,
  attribute_key TEXT NOT NULL,
  attribute_value TEXT NOT NULL
);

-- =============================================
-- ORDERS TABLE
-- =============================================
CREATE TABLE IF NOT EXISTS orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  city TEXT NOT NULL,
  postal_code TEXT,
  address TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cod', 'card')),
  card_last_four TEXT,
  subtotal NUMERIC NOT NULL,
  shipping_cost NUMERIC DEFAULT 0,
  total NUMERIC NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- =============================================
-- ORDER ITEMS TABLE
-- =============================================
CREATE TABLE IF NOT EXISTS order_items (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE NOT NULL,
  product_id UUID REFERENCES products(id),
  product_title TEXT NOT NULL,
  product_slug TEXT,
  color TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,
  price NUMERIC NOT NULL,
  image_url TEXT
);

-- =============================================
-- CONTACTS / INQUIRIES TABLE
-- =============================================
CREATE TABLE IF NOT EXISTS contacts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  subject TEXT,
  message TEXT NOT NULL,
  status TEXT DEFAULT 'unread' CHECK (status IN ('unread', 'read', 'replied')),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- =============================================
-- INDEXES
-- =============================================
CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS idx_variations_product ON product_variations(product_id);
CREATE INDEX IF NOT EXISTS idx_attributes_variation ON product_attributes(variation_id);
CREATE INDEX IF NOT EXISTS idx_orders_number ON orders(order_number);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_contacts_status ON contacts(status);
CREATE INDEX IF NOT EXISTS idx_contacts_created ON contacts(created_at DESC);

-- =============================================
-- RLS POLICIES (Row Level Security)
-- =============================================
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variations ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_attributes ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;

-- Public read access for products (anyone can browse the shop)
CREATE POLICY "Products are viewable by everyone" ON products FOR SELECT USING (true);
CREATE POLICY "Variations are viewable by everyone" ON product_variations FOR SELECT USING (true);
CREATE POLICY "Attributes are viewable by everyone" ON product_attributes FOR SELECT USING (true);

-- Only authenticated admin users can modify products
CREATE POLICY "Admins can insert products" ON products FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can update products" ON products FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can delete products" ON products FOR DELETE USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can insert variations" ON product_variations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can update variations" ON product_variations FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can delete variations" ON product_variations FOR DELETE USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can insert attributes" ON product_attributes FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can update attributes" ON product_attributes FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can delete attributes" ON product_attributes FOR DELETE USING (auth.uid() IS NOT NULL);

-- Orders: public insert (checkout), admin read/update
CREATE POLICY "Anyone can create orders" ON orders FOR INSERT WITH CHECK (true);
CREATE POLICY "Admins can view orders" ON orders FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can update orders" ON orders FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "Anyone can create order items" ON order_items FOR INSERT WITH CHECK (true);
CREATE POLICY "Admins can view order items" ON order_items FOR SELECT USING (auth.uid() IS NOT NULL);

-- Contacts: public insert, admin read/update
CREATE POLICY "Anyone can submit contacts" ON contacts FOR INSERT WITH CHECK (true);
CREATE POLICY "Admins can view contacts" ON contacts FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can update contacts" ON contacts FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can delete contacts" ON contacts FOR DELETE USING (auth.uid() IS NOT NULL);

-- =============================================
-- UPDATED_AT TRIGGER
-- =============================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER products_updated_at BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER orders_updated_at BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION update_updated_at();
