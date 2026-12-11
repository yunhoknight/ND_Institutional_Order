CREATE TABLE portal_notice (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  created_by VARCHAR(40) NOT NULL
);

CREATE TABLE support_inquiry (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  receipt_code CHAR(16) NOT NULL UNIQUE,
  order_id VARCHAR(36),
  org VARCHAR(150) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  reply TEXT,
  replied_at VARCHAR(40),
  replied_by VARCHAR(40),
  FOREIGN KEY (order_id) REFERENCES request_order(id)
);
