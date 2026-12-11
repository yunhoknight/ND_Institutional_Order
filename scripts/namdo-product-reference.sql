-- MySQL 8 / 남도장터 상품 게시 준비 및 대량주문 코드 대조용 SELECT
-- 승인·판매 중인 원상품의 하위상품과 옵션을 조회한다. 배송정책이 없어도 상품행을 보존한다.
-- 전체본이 필요하면 그대로 실행하고, 특정 상품·몰·용도만 필요하면 target의 조건을 사용한다.
WITH target AS (
    SELECT s.*
    FROM namdo_product.INFO_SUB_PRODUCT AS s
    JOIN namdo_product.INFO_PRODUCT AS p ON p.PRODUCT_SEQ = s.MASTER_PRODUCT_SEQ
    WHERE p.IS_DELETED = 'N' AND p.IS_ACTIVATED = 'Y'
      AND s.IS_DELETED = 'N' AND s.IS_ACTIVATED = 'Y'
      AND p.ACTIVE_TYPE = 'ACTIVE' AND p.APPROVAL_STATUS = 'APPROVAL'
      -- AND p.PRODUCT_SEQ = 16740            -- 원상품 번호로 찾을 때
      -- AND s.SUB_PRODUCT_CODE = '000123'   -- 하위상품 코드로 찾을 때
      -- AND s.SUB_PRODUCT_TYPE = 'BULK_ORDER'
      -- AND s.MARKET_SEQ = 123              -- 하위상품 몰 번호로 좁힐 때
),
product_rows AS (
    -- 옵션 없는 기본상품은 1행. 추가옵션이 있어도 기본행을 보존한다.
    SELECT s.SUB_PRODUCT_SEQ, NULL AS option_seq, 'BASE' AS row_kind
    FROM target AS s
    WHERE s.IS_OPTION = 'N'

    UNION ALL

    -- 옵션상품은 활성 옵션당 1행. 필수 옵션이 하나도 없으면 점검행을 남긴다.
    SELECT s.SUB_PRODUCT_SEQ, o.SUB_PRODUCT_OPTION_SEQ,
           CASE WHEN o.SUB_PRODUCT_OPTION_SEQ IS NULL THEN 'MISSING_OPTION'
                ELSE 'OPTION' END AS row_kind
    FROM target AS s
    LEFT JOIN namdo_product.INFO_SUB_PRODUCT_OPTION AS o
           ON o.SUB_PRODUCT_SEQ = s.SUB_PRODUCT_SEQ
          AND o.IS_ACTIVATED = 'Y' AND o.IS_DELETED = 'N'
    WHERE s.IS_OPTION = 'Y'
       OR (s.IS_ADDITIONAL_OPTION = 'Y' AND o.SUB_PRODUCT_OPTION_SEQ IS NOT NULL)
),
individual_policy_key AS (
    -- PRODUCT_SEQ에 유일 제약이 없다. 활성 정책이 하나일 때만 적용하고 중복은 점검 대상으로 남긴다.
    SELECT i.PRODUCT_SEQ, COUNT(*) AS policy_count,
           CASE WHEN COUNT(*) = 1 THEN MIN(i.SHIPPING_AMOUNT_POLICY_SEQ) END AS policy_seq
    FROM namdo_product.INFO_INDIVIDUAL_SHIPPING_AMOUNT_POLICY AS i
    WHERE i.IS_ACTIVATED = 'Y' AND i.IS_DELETED = 'N'
    GROUP BY i.PRODUCT_SEQ
)
SELECT
    p.PRODUCT_SEQ                       AS 원상품번호,
    p.PRODUCT_CODE                      AS 원상품코드,
    p.PRODUCT_NAME                      AS 원상품명,
    s.SUB_PRODUCT_SEQ                   AS 하위상품번호,
    s.SUB_PRODUCT_CODE                  AS 하위상품코드,
    CONCAT('https://www.jnmall.kr/product/', p.PRODUCT_SEQ, '-', s.SUB_PRODUCT_SEQ) AS 대표링크,
    s.SUB_PRODUCT_TYPE                  AS 하위상품유형,
    COALESCE(NULLIF(TRIM(s.SUB_PRODUCT_NAME), ''), p.PRODUCT_NAME) AS 상품명,
    r.row_kind                          AS 행구분,
    s.IS_OPTION                         AS 옵션사용,
    s.IS_ADDITIONAL_OPTION              AS 추가옵션사용,
    o.SUB_PRODUCT_OPTION_SEQ            AS 하위상품옵션번호,
    o.SOURCE_PRODUCT_OPTION_SEQ         AS 원본마스터옵션번호,
    o.OPTION_NAME                       AS 옵션명,
    o.OPTION_TYPE                       AS 옵션유형,
    o.IS_DEFAULT                        AS 기본선택옵션여부,
    p.SELLER_SEQ                        AS 공급업체번호,
    p.SELLER_BUSINESS_NAME              AS 공급업체명,
    p.PACKAGING_UNIT_CONTENT_INFO       AS 포장규격,
    CASE p.IS_TAXATION WHEN 'Y' THEN '과세' WHEN 'N' THEN '면세' END AS 과세구분,
    s.EXPOSURE_PRICE                    AS 표시소비자가,
    s.CONSUMER_PRICE                    AS 하위상품판매가,
    o.CONSUMER_PRICE                    AS 옵션판매가,
    s.SUPPLY_PRICE                      AS 하위상품공급단가,
    o.SUPPLY_PRICE                      AS 옵션공급단가,
    s.PRODUCT_DISCOUNT_RATE             AS 등록할인율,
    s.MINIMUM_PURCHASE_QUANTITY         AS 최소구매수량원문,
    s.MAXIMUM_PURCHASE_QUANTITY         AS 최대구매수량원문,
    s.STOCK_MANAGEMENT_TYPE             AS 재고관리방식,
    s.STOCK_QUANTITY                    AS 하위상품재고,
    o.STOCK_QUANTITY                    AS 옵션재고,
    p.MARKET_SEQ                        AS 원상품몰번호,
    s.MARKET_SEQ                        AS 하위상품몰번호,
    s.COUNTYMARKET_CODE                 AS 하위상품시군몰코드,
    p.APPROVAL_STATUS                   AS 원상품승인상태,
    s.APPROVAL_STATUS                   AS 하위상품승인상태,
    p.ACTIVE_TYPE                       AS 원상품판매상태,
    s.ACTIVE_TYPE                       AS 하위상품판매상태,
    s.IS_EXPOSURE                       AS 하위상품노출여부,
    p.SALES_PERIOD_TYPE                 AS 원상품판매기간구분,
    p.SALES_START_DATE                  AS 원상품판매시작일,
    p.SALES_END_DATE                    AS 원상품판매종료일,
    s.SALES_PERIOD_TYPE                 AS 하위상품판매기간구분,
    s.SALES_START_DATE                  AS 하위상품판매시작일,
    s.SALES_END_DATE                    AS 하위상품판매종료일,
    p.SHIPPING_FEE_POLICY               AS 배송비정책,
    p.SHIPPING_AMOUNT_POLICY_SEQ        AS 배송비정책번호,
    p.IS_FREE_SHIPPING                  AS 무료배송여부,
    CASE WHEN NULLIF(TRIM(p.SHIPPING_FEE_POLICY), '') IS NULL THEN '미지정'
         WHEN p.SHIPPING_FEE_POLICY NOT IN ('SHIPPING_COMPANY', 'PRODUCT_INDIVIDUAL') THEN '정책구분 확인 필요'
         WHEN k.policy_count > 1 THEN '활성 개별정책 중복'
         WHEN p.SHIPPING_FEE_POLICY = 'SHIPPING_COMPANY' AND p.SHIPPING_AMOUNT_POLICY_SEQ IS NULL THEN '미지정'
         WHEN sp.SHIPPING_AMOUNT_POLICY_SEQ IS NULL AND ip.SHIPPING_AMOUNT_POLICY_SEQ IS NULL THEN '유효정책 없음'
         ELSE '조회됨' END               AS 배송비정책조회상태,
    -- 정책 구분에 따라 두 JOIN 중 하나만 성립한다. 선택된 정책의 NULL과 0원을 그대로 내보낸다.
    COALESCE(ip.SHIPPING_COMPANY_SEQ, sp.SHIPPING_COMPANY_SEQ) AS 배송업체번호,
    COALESCE(ip.SHIPPING_AMOUNT_TYPE, sp.SHIPPING_AMOUNT_TYPE) AS 배송비유형,
    COALESCE(ip.BASIC_SHIPPING_AMOUNT, sp.BASIC_SHIPPING_AMOUNT) AS 기본배송비,
    COALESCE(ip.FREE_SHIPPING_THRESHOLD, sp.FREE_SHIPPING_THRESHOLD) AS 무료배송기준금액,
    COALESCE(ip.SHIPPING_AMOUNT_POLICY_TYPE, sp.SHIPPING_AMOUNT_POLICY_TYPE) AS 배송비부과기준,
    COALESCE(ip.SHIPPING_AMOUNT_CRITERIA_BY_QUANTITY,
             CAST(sp.SHIPPING_AMOUNT_CRITERIA_BY_QUANTITY AS CHAR)) AS 배송비부과기준수량,
    COALESCE(ip.IS_JEJU_AREA_SHIPPING, sp.IS_JEJU_AREA_SHIPPING) AS 제주배송여부,
    COALESCE(ip.JEJU_AREA_SHIPPING_AMOUNT, sp.JEJU_AREA_SHIPPING_AMOUNT) AS 제주지역배송비,
    COALESCE(ip.IS_MOUNTAIN_AREA_SHIPPING, sp.IS_MOUNTAIN_AREA_SHIPPING) AS 도서산간배송여부,
    COALESCE(ip.MOUNTAIN_AREA_SHIPPING_AMOUNT, sp.MOUNTAIN_AREA_SHIPPING_AMOUNT) AS 도서산간지역배송비,
    COALESCE(ip.SHIPPING_INFORMATION_MESSAGE, sp.SHIPPING_INFORMATION_MESSAGE) AS 배송안내문구,
    COALESCE(ip.SHIPPING_AMOUNT_POLICY_SEQ, sp.SHIPPING_AMOUNT_POLICY_SEQ) AS 적용배송비정책번호
FROM product_rows AS r
JOIN target AS s ON s.SUB_PRODUCT_SEQ = r.SUB_PRODUCT_SEQ
JOIN namdo_product.INFO_PRODUCT AS p ON p.PRODUCT_SEQ = s.MASTER_PRODUCT_SEQ
LEFT JOIN namdo_product.INFO_SUB_PRODUCT_OPTION AS o ON o.SUB_PRODUCT_OPTION_SEQ = r.option_seq
LEFT JOIN namdo_market.INFO_SHIPPING_AMOUNT_POLICY AS sp
       ON p.SHIPPING_FEE_POLICY = 'SHIPPING_COMPANY'
      AND sp.SHIPPING_AMOUNT_POLICY_SEQ = p.SHIPPING_AMOUNT_POLICY_SEQ
      AND sp.IS_ACTIVATED = 'Y' AND sp.IS_DELETED = 'N'
LEFT JOIN individual_policy_key AS k
       ON p.SHIPPING_FEE_POLICY = 'PRODUCT_INDIVIDUAL' AND k.PRODUCT_SEQ = p.PRODUCT_SEQ
LEFT JOIN namdo_product.INFO_INDIVIDUAL_SHIPPING_AMOUNT_POLICY AS ip
       ON ip.SHIPPING_AMOUNT_POLICY_SEQ = k.policy_seq
ORDER BY p.PRODUCT_SEQ, s.SUB_PRODUCT_SEQ, r.row_kind, o.SUB_PRODUCT_OPTION_SEQ;
