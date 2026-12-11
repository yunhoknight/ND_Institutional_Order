CREATE TABLE quote_supplier (
  id INTEGER PRIMARY KEY,
  revision INTEGER NOT NULL,
  company VARCHAR(120) NOT NULL,
  registration VARCHAR(12) NOT NULL,
  representative VARCHAR(80) NOT NULL,
  address VARCHAR(250) NOT NULL,
  telephone VARCHAR(40) NOT NULL,
  email VARCHAR(200) NOT NULL
);
INSERT INTO quote_supplier VALUES (1, 1, '재단법인 남도장터', '', '', '', '', '');
