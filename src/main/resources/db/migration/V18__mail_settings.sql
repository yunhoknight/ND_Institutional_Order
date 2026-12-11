CREATE TABLE mail_settings (
  id INT PRIMARY KEY,
  revision INT NOT NULL,
  smtp_host VARCHAR(253) NOT NULL,
  smtp_port INT NOT NULL,
  tls_mode VARCHAR(12) NOT NULL,
  sender_address VARCHAR(254) NOT NULL,
  sender_name VARCHAR(120) NOT NULL,
  reply_to VARCHAR(254),
  auth_user TEXT,
  auth_password TEXT
);
INSERT INTO mail_settings (id,revision,smtp_host,smtp_port,tls_mode,sender_address,sender_name)
VALUES (1,0,'',587,'STARTTLS','','남도장터');
