ALTER TABLE quote_supplier ADD COLUMN bank_account VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE request_order ADD COLUMN quote_rate INT;
ALTER TABLE request_order ADD COLUMN quote_issued DATE;
ALTER TABLE request_order ADD COLUMN quote_valid_until DATE;
ALTER TABLE request_order ADD COLUMN quote_shipping BIGINT;
