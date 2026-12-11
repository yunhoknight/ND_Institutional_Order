ALTER TABLE product_reference_source ADD generation BIGINT NOT NULL DEFAULT 0;
CREATE TABLE daily_catalog_import (
    id VARCHAR(36) PRIMARY KEY,
    base_rev BIGINT NOT NULL,
    base_generation BIGINT NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    digest CHAR(64) NOT NULL,
    business_day DATE NOT NULL,
    summary MEDIUMTEXT NOT NULL,
    pending LONGBLOB,
    applied_at VARCHAR(40)
);
