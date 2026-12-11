CREATE TABLE order_payment (
  order_id VARCHAR(36) PRIMARY KEY,
  payment_method VARCHAR(30) NOT NULL,
  evidence_type VARCHAR(30) NOT NULL,
  paid_amount BIGINT NOT NULL,
  paid_by VARCHAR(40) NOT NULL,
  paid_at VARCHAR(40) NOT NULL,
  file_name VARCHAR(180) NOT NULL,
  media_type VARCHAR(40) NOT NULL,
  proof MEDIUMBLOB NOT NULL,
  FOREIGN KEY(order_id) REFERENCES request_order(id)
);
UPDATE request_order SET state_label='견적 확정' WHERE quote_issued IS NOT NULL AND state_label <> '최종 확정';
