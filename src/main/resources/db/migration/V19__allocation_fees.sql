ALTER TABLE allocation ADD COLUMN base_fee bigint;
ALTER TABLE allocation ADD COLUMN extra_fee bigint;
ALTER TABLE request_order ADD COLUMN quote_base_fee bigint;
