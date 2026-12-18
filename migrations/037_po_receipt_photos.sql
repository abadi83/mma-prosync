CREATE TABLE IF NOT EXISTS po_receipt_photos (
 id UUID PRIMARY KEY,
 toko_id UUID NOT NULL,
 no_po TEXT NOT NULL,
 sku TEXT NOT NULL,
 actor TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS po_receipt_photos_lookup ON po_receipt_photos(toko_id, no_po, sku);
