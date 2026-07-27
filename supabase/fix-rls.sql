-- Disable RLS on all tables - admin is protected by Next.js middleware auth
ALTER TABLE products DISABLE ROW LEVEL SECURITY;
ALTER TABLE product_variations DISABLE ROW LEVEL SECURITY;
ALTER TABLE product_attributes DISABLE ROW LEVEL SECURITY;
ALTER TABLE orders DISABLE ROW LEVEL SECURITY;
ALTER TABLE order_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE contacts DISABLE ROW LEVEL SECURITY;

-- Drop all existing policies (clean up)
DO $$ BEGIN
  DROP POLICY IF EXISTS "Products are viewable by everyone" ON products;
  DROP POLICY IF EXISTS "Admins can insert products" ON products;
  DROP POLICY IF EXISTS "Admins can update products" ON products;
  DROP POLICY IF EXISTS "Admins can delete products" ON products;
  DROP POLICY IF EXISTS "Variations are viewable by everyone" ON product_variations;
  DROP POLICY IF EXISTS "Admins can insert variations" ON product_variations;
  DROP POLICY IF EXISTS "Admins can update variations" ON product_variations;
  DROP POLICY IF EXISTS "Admins can delete variations" ON product_variations;
  DROP POLICY IF EXISTS "Attributes are viewable by everyone" ON product_attributes;
  DROP POLICY IF EXISTS "Admins can insert attributes" ON product_attributes;
  DROP POLICY IF EXISTS "Admins can update attributes" ON product_attributes;
  DROP POLICY IF EXISTS "Admins can delete attributes" ON product_attributes;
  DROP POLICY IF EXISTS "Anyone can create orders" ON orders;
  DROP POLICY IF EXISTS "Admins can view orders" ON orders;
  DROP POLICY IF EXISTS "Admins can update orders" ON orders;
  DROP POLICY IF EXISTS "Anyone can create order items" ON order_items;
  DROP POLICY IF EXISTS "Admins can view order items" ON order_items;
  DROP POLICY IF EXISTS "Anyone can submit contacts" ON contacts;
  DROP POLICY IF EXISTS "Admins can view contacts" ON contacts;
  DROP POLICY IF EXISTS "Admins can update contacts" ON contacts;
  DROP POLICY IF EXISTS "Admins can delete contacts" ON contacts;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
