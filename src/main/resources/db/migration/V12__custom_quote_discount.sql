ALTER TABLE request_order ADD COLUMN quote_custom_rate DECIMAL(5,2);
ALTER TABLE request_order ADD COLUMN quote_fixed_discount BIGINT;
ALTER TABLE request_order ADD COLUMN quote_total BIGINT;
ALTER TABLE confirmed_item_price ADD COLUMN extra_won_qty BIGINT NOT NULL DEFAULT 0;
