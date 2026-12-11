CREATE TABLE staff_account (
  username VARCHAR(40) PRIMARY KEY,
  display_name VARCHAR(80) NOT NULL,
  account_role VARCHAR(12) NOT NULL,
  password_hash VARCHAR(120) NOT NULL,
  enabled BOOLEAN NOT NULL,
  intake BOOLEAN NOT NULL,
  purchase BOOLEAN NOT NULL,
  settlement BOOLEAN NOT NULL,
  verification BOOLEAN NOT NULL,
  revision INT NOT NULL
);
INSERT INTO staff_account VALUES
('manager','관리자','manager','KpHXZT9ussQz5bbV+Qd4tA==:wHRqddhKvsxDt3KXKcb+zSxoeDXBeNmocgInPIemI/g=',TRUE,TRUE,TRUE,TRUE,TRUE,1),
('uploader','상품 업로드 담당자','uploader','YWdorMlDQ+BxZepEb6afPQ==:7BS4SuGBmWuJImjw3ObKEZyHwLf19KQptWUZsNpuX28=',TRUE,FALSE,TRUE,FALSE,FALSE,1),
('operator','주문 운영 담당자','operator','RN3yLhMfdN4cKIa8LMHGnQ==:NxNRrXasSzhIXaPT4TnA2z3dXjM0Cw9yfSpxItHAJSM=',TRUE,TRUE,TRUE,FALSE,TRUE,1);
