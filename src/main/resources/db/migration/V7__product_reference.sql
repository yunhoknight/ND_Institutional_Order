CREATE TABLE product_reference (
    source_row INT PRIMARY KEY,
    master_no VARCHAR(40) NOT NULL,
    master_code VARCHAR(100),
    sub_no VARCHAR(40) NOT NULL,
    sub_code VARCHAR(100) NOT NULL,
    product_name VARCHAR(500) NOT NULL,
    payload MEDIUMTEXT NOT NULL
);
CREATE INDEX idx_reference_sub_code ON product_reference(sub_code);
CREATE INDEX idx_reference_master ON product_reference(master_no);
CREATE TABLE product_reference_source (
    id INT PRIMARY KEY,
    file_name VARCHAR(255) NOT NULL,
    digest CHAR(64) NOT NULL,
    row_count INT NOT NULL
);
