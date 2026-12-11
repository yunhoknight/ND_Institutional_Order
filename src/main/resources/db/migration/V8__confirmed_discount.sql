ALTER TABLE confirmed_order_export ADD COLUMN discount_rate INT;
CREATE TABLE confirmed_item_price (
    order_id VARCHAR(36) NOT NULL,
    item_key VARCHAR(200) NOT NULL,
    unit_price BIGINT NOT NULL,
    PRIMARY KEY(order_id, item_key),
    FOREIGN KEY(order_id) REFERENCES confirmed_order_export(order_id)
);
