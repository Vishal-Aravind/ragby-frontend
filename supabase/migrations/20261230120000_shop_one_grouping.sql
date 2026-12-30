-- Shop: one grouping, not two.
--
-- Products used to sit inside a "catalog" AND carry their own free-text
-- `category`. The dashboard called both of them "Category", and the flow's
-- shop button could only point at ONE catalog -- so a shop with a Toys and a
-- Keychains catalog showed customers only Toys, with nothing on screen to
-- explain where the rest went.
--
-- Catalogs are now an invisible container (Shopify sync still needs one row,
-- and historical orders reference catalog ids). `products.category` is the
-- only grouping the merchant and the customer both see.
--
-- Run this BEFORE deploying. Safe to re-run.
--
-- BEFORE running step 2, keep a copy of the current values -- it overwrites
-- them and cannot be undone:
--
--   select p.id, p.name, p.category as old_category, c.name as catalog
--   from public.products p join public.catalogs c on c.id = p.catalog_id;

-- 1. A switched-off catalog used to hide its products from customers. That
--    becomes per-product availability, which the merchant can see and undo --
--    otherwise step 3 would silently put them back on sale.
update public.products p
   set is_available = false
  from public.catalogs c
 where c.id = p.catalog_id
   and c.is_active = false;

-- 2. The catalog name becomes the product's category: it is the name the
--    merchant actually chose as a grouping. Shopify's own catalog is skipped
--    -- "Shopify Products" is a container, not a category.
update public.products p
   set category = c.name
  from public.catalogs c
 where c.id = p.catalog_id
   and coalesce(c.source, '') <> 'shopify'
   and coalesce(c.name, '') <> '';

-- 3. Catalogs no longer gate what customers can see.
update public.catalogs
   set is_active = true
 where is_active = false;
