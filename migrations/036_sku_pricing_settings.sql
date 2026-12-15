ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS pricing_settings JSONB;
