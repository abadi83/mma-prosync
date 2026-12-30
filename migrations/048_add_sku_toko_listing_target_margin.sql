-- Migration: 048_add_sku_toko_listing_target_margin.sql
-- Target margin PER LISTING (per SKU per toko).
-- Default: NULL = ikut setelan toko (marketplace_toko.target_margin_persen).
-- Bila diisi: menimpa setelan toko untuk SKU ini saja.
--
-- Berguna karena target margin tiap produk bisa berbeda:
-- mis. produk cepat laku cukup 15%, produk premium 45%.

ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS target_margin_override NUMERIC(6,2);

COMMENT ON COLUMN sku_toko_listing.target_margin_override IS
  'Target margin khusus SKU ini (%). NULL = ikut setelan toko.';
