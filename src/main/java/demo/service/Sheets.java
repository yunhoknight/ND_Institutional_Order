package demo.service;

import demo.model.Problem;

import java.io.*;
import java.util.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.*;

class Sheets {
  private static final java.util.regex.Pattern NAMDO_PRODUCT_PATH =
      java.util.regex.Pattern.compile("/product/([1-9][0-9]{0,19}-[1-9][0-9]{0,19})/?");
  static final String[] COLUMNS = {
    "상품코드", "상품명", "대표링크", "공급업체코드", "옵션조합코드", "옵션명/값", "판매단가", "할인단가", "과세구분", "판매상태", "최소", "단위",
    "최대", "적용범위"
  };

  static String cell(Row row, int i) {
    Cell c = row.getCell(i);
    if (c == null) return "";
    return switch (c.getCellType()) {
      case STRING -> c.getStringCellValue().strip();
      case NUMERIC ->
          java.math.BigDecimal.valueOf(c.getNumericCellValue())
              .stripTrailingZeros()
              .toPlainString();
      case BLANK -> "";
      default -> throw new IllegalArgumentException("지원하지 않는 셀 유형");
    };
  }

  static List<Map<String, String>> read(Sheet sheet, String[] columns, List<String> errors) {
    List<Map<String, String>> result = new ArrayList<>();
    int limit = columns == COLUMNS ? 40000 : 2000;
    if (sheet == null || sheet.getRow(0) == null || sheet.getLastRowNum() > limit) {
      errors.add("시트 없음 또는 " + limit + "행 초과");
      return result;
    }
    Map<String, Integer> headers = new HashMap<>();
    Row header = sheet.getRow(0);
    for (int i = 0; i < header.getLastCellNum(); i++) {
      String name = cell(header, i);
      if (headers.put(name, i) != null) errors.add("중복 열 " + name);
    }
    for (String k : columns)
      if (!headers.containsKey(k)
          && !(columns == COLUMNS && List.of("최소", "단위", "최대", "적용범위").contains(k)))
        errors.add("필수 열 " + k);
    if (!errors.isEmpty()) return result;
    for (int n = 1; n <= sheet.getLastRowNum(); n++) {
      Row row = sheet.getRow(n);
      if (row == null) continue;
      Map<String, String> record = new LinkedHashMap<>();
      for (String col : columns) {
        if (!headers.containsKey(col)) {
          record.put(
              col,
              switch (col) {
                case "최대" -> "100000";
                case "적용범위" -> "배송행";
                default -> "1";
              });
          continue;
        }
        int i = headers.get(col);
        try {
          String v = cell(row, i);
          Cell raw = row.getCell(i);
          if (raw != null
              && raw.getCellType() == CellType.NUMERIC
              && (col.contains("코드") || col.contains("번호") || col.contains("연락처")))
            throw new IllegalArgumentException("문자열 필요");
          record.put(col, v);
        } catch (Exception e) {
          errors.add((n + 1) + "행 " + col + " " + e.getMessage());
        }
      }
      if (record.values().stream().anyMatch(v -> !v.isBlank())) {
        if (columns == COLUMNS) {
          for (String field : ShippingPolicy.COLUMNS) {
            Integer idx=headers.get(field);
            if (idx!=null && !cell(row,idx).isBlank()) record.put(field,cell(row,idx));
          }
          Integer free=headers.get("무료배송여부");
          if (free!=null && !cell(row,free).isBlank()) record.put("무료배송여부",cell(row,free));
        }
        if (columns == COLUMNS || columns == Orders.ITEMS) {
          for (String field : List.of("업체명", "공급업체명")) {
            Integer idx = headers.get(field);
            if (idx != null && !cell(row,idx).isBlank()) {
              record.put("업체명", cell(row,idx));
              break;
            }
          }
        }
        if (columns == COLUMNS && headers.containsKey("기관할인기준")) {
          for (String field : List.of("기관할인기준", "공급단가")) {
            Integer idx = headers.get(field);
            if (idx != null && !cell(row,idx).isBlank()) record.put(field,cell(row,idx));
          }
        }
        record.put("_row", "" + (n + 1));
        result.add(record);
      }
    }
    return result;
  }

  static String demoSupplier(String code, String link) {
    if (code.equals("S01") && link.equals("https://market.example/product?id=A")) return "가상 나주배 농원";
    if (code.equals("S02") && link.equals("https://market.example/product?id=B")) return "가상 쌀 영농조합";
    return "";
  }

  static String link(String value) {
    try {
      var u = new java.net.URI(value);
      if ("https".equalsIgnoreCase(u.getScheme()) && "www.jnmall.kr".equalsIgnoreCase(u.getRawAuthority())) {
        var path = NAMDO_PRODUCT_PATH.matcher(u.getRawPath());
        if (path.matches() && (u.getRawQuery() == null
            || u.getRawQuery().matches("utm_[a-z_]+=[^&]+(&utm_[a-z_]+=[^&]+)*"))) {
          return path.group(1);
        }
      }
      if (!"https".equals(u.getScheme())
          || !"market.example".equals(u.getRawAuthority())
          || !"/product".equals(u.getPath())) throw new Exception();
      String key = null;
      for (String p : u.getRawQuery().split("&")) {
        if (p.matches("id=[a-zA-Z0-9_-]{1,80}") && key == null) key = p.substring(3);
        else if (!p.matches("utm_[a-z_]+=[^&]*")) throw new Exception();
      }
      if (key != null) return key;
    } catch (Exception ignored) {
    }
    throw new Problem(422, "허용되지 않은 상품 링크", "남도장터 상품 링크 예시 https://www.jnmall.kr/product/1-55");
  }

  static long number(String v, long min, long max) {
    try {
      long n = Long.parseLong(v);
      if (n >= min && n <= max) return n;
    } catch (Exception ignored) {
    }
    throw new IllegalArgumentException(min + "~" + max + " 정수 필요");
  }

  static void sheet(XSSFWorkbook w, String title, String[] header, String[][] rows) {
    var s = w.createSheet(title);
    List<String[]> data = new ArrayList<>();
    data.add(header);
    data.addAll(Arrays.asList(rows));
    int i = 0;
    for (var line : data) {
      var r = s.createRow(i++);
      for (int j = 0; j < line.length; j++) r.createCell(j).setCellValue(line[j]);
    }
    s.createFreezePane(0, 1);
    for (i = 0; i < header.length; i++) s.setColumnWidth(i, Math.min(60, i == 2 ? 45 : 19) * 256);
  }

  static byte[] example(String kind) throws IOException {
    try (var w = new XSSFWorkbook();
        var out = new ByteArrayOutputStream()) {
      var a =
          new String[] {
            "001",
            "가상 나주배",
            "https://market.example/product?id=A",
            "S01",
            "01",
            "선물 / 소",
            "10000",
            "9000",
            "면세",
            "판매",
            "1",
            "1",
            "100",
            "옵션합계"
          };
      var b = a.clone();
      b[4] = "02";
      b[5] = "선물 / 대";
      b[6] = "15000";
      b[7] = "14000";
      var c =
          new String[] {
            "002",
            "가상 쌀",
            "https://market.example/product?id=B",
            "S02",
            "BASE",
            "",
            "8000",
            "8000",
            "면세",
            "판매",
            "1",
            "1",
            "100",
            "배송행"
          };
      if (kind.equals("changed")) a[7] = "9500";
      if (kind.equals("invalid")) b[7] = "";
      sheet(
          w,
          "일일상품",
          COLUMNS,
          kind.equals("changed") ? new String[][] {a, b} : new String[][] {a, b, c});
      w.write(out);
      return out.toByteArray();
    }
  }
}
