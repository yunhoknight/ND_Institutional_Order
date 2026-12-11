CREATE TABLE confirmed_order_export (
  order_id varchar(36) PRIMARY KEY,
  confirmed_by varchar(40) NOT NULL,
  confirmed_at varchar(40) NOT NULL,
  shipping_total bigint NOT NULL,
  gross_total bigint NOT NULL,
  payment_method varchar(30) NOT NULL,
  workbook mediumblob NOT NULL,
  FOREIGN KEY(order_id) REFERENCES request_order(id)
);
