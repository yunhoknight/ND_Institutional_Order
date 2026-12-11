package demo.service;

import demo.model.Problem;

import static demo.service.Intake.check;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.time.LocalDate;
import java.util.*;
import org.apache.commons.csv.*;

final class DailyProductCsv {
  private static final Set<String> REQUIRED = Set.of(("""
      원상품번호 원상품코드 하위상품번호 하위상품코드 상품명 행구분 하위상품옵션번호 옵션명 옵션유형 공급업체번호 공급업체명
      과세구분 하위상품판매가 옵션판매가 하위상품공급단가 옵션공급단가 최소구매수량원문 최대구매수량원문 재고관리방식 하위상품재고 옵션재고
      원상품승인상태 하위상품승인상태 원상품판매상태 하위상품판매상태 하위상품노출여부 원상품판매기간구분 원상품판매시작일
      원상품판매종료일 하위상품판매기간구분 하위상품판매시작일 하위상품판매종료일
      """).strip().split("\\s+"));

  interface Visitor { void visit(Map<String,String> row, int number); }

  static int read(byte[] bytes, Visitor visitor) {
    String text;
    try {
      text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
    } catch (CharacterCodingException e) {
      try { text = Charset.forName("MS949").newDecoder().decode(ByteBuffer.wrap(bytes)).toString(); }
      catch (CharacterCodingException invalid) { throw new Problem(422,"CSV 인코딩 확인","UTF-8 또는 MS949"); }
    }
    if (text.startsWith("\uFEFF")) text = text.substring(1);
    var format = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true)
        .setDuplicateHeaderMode(DuplicateHeaderMode.DISALLOW).setNullString("\\N").build();
    try (var csv = CSVParser.parse(text, format)) {
      check(csv.getHeaderNames().containsAll(REQUIRED), "상품목록 CSV 필수 열을 확인하세요");
      int count = 0;
      for (var record : csv) {
        check(++count <= 100000 && record.isConsistent(), (count+1) + "행 열 수 또는 최대 행 수 확인");
        var row = record.toMap();
        check(value(row,"상품명").length() <= 500 && !value(row,"상품명").isEmpty()
            && value(row,"원상품코드").length() <= 100 && value(row,"하위상품코드").length() <= 79
            && !value(row,"하위상품코드").isEmpty(), (count+1)+"행 상품명·코드");
        visitor.visit(row, count+1);
      }
      check(count > 0, "빈 상품목록 CSV");
      return count;
    } catch (IOException | java.io.UncheckedIOException | IllegalArgumentException e) {
      throw new Problem(422,"상품목록 CSV 형식을 확인하세요",Objects.toString(e.getMessage(),""));
    }
  }

  static String value(Map<String,String> r, String field) { return Objects.toString(r.get(field),"").strip(); }

  static String key(Map<String,String> r) {
    String master=value(r,"원상품번호"), sub=value(r,"하위상품번호"), option=value(r,"하위상품옵션번호");
    String kind=value(r,"행구분");
    boolean noOption=kind.equals("BASE") || kind.equals("MISSING_OPTION");
    check(master.matches("[1-9][0-9]{0,19}") && sub.matches("[1-9][0-9]{0,19}")
        && (noOption ? option.isEmpty() : kind.equals("OPTION") && option.matches("[1-9][0-9]{0,19}")),
        "원상품·하위상품·옵션 식별자 확인");
    return master+"-"+sub+"/"+(noOption ? kind : option);
  }

  // The same price, availability and quantity rules as the initial institutional catalog.
  static Map<String,String> offer(Map<String,String> r, LocalDate day) {
    if (value(r,"행구분").equals("MISSING_OPTION")) return null;
    for (String p : List.of("원상품","하위상품")) {
      if (!value(r,p+"승인상태").equals("APPROVAL") || !value(r,p+"판매상태").equals("ACTIVE")) return null;
      if (value(r,p+"판매기간구분").equals("LIM_SALE") && (value(r,p+"판매시작일").compareTo(day.toString()) > 0
          || value(r,p+"판매종료일").compareTo(day.toString()) < 0)) return null;
    }
    boolean base=value(r,"행구분").equals("BASE");
    if (!value(r,"하위상품노출여부").equals("Y") || !base && (!value(r,"옵션유형").equals("NORMAL") || value(r,"옵션명").isEmpty())) return null;
    String price=value(r,base ? "하위상품판매가":"옵션판매가");
    if (price.isEmpty()) return null;
    long sale=Long.parseLong(price);
    if (sale<=0 || sale>100000000) return null;
    long min=Long.parseLong(value(r,"최소구매수량원문")), max=Math.min(100000, Long.parseLong(value(r,"최대구매수량원문")));
    if (value(r,"재고관리방식").equals("LIMITED")) {
      boolean known=false;
      for (String col : base ? List.of("하위상품재고") : List.of("하위상품재고","옵션재고")) {
        String stock=value(r,col);
        if (!stock.isEmpty()) { max=Math.min(max,Long.parseLong(stock)); known=true; }
      }
      if (!known) return null;
    }
    if (min<=0 || min>max) return null;
    String[] values={value(r,"하위상품코드"),value(r,"상품명"),"https://www.jnmall.kr/product/"+value(r,"원상품번호")+"-"+value(r,"하위상품번호"),
        value(r,"공급업체번호"),base?"BASE":value(r,"하위상품옵션번호"),value(r,"옵션명"),Long.toString(sale),Long.toString((sale*90+50)/100),
        value(r,"과세구분"),"판매",Long.toString(min),"1",Long.toString(max),"옵션합계"};
    check(!values[0].contains("/") && !values[3].isEmpty() && Set.of("과세","면세").contains(values[8]), "판매 상품의 코드·업체·과세구분");
    var offer=new LinkedHashMap<String,String>();
    for (int i=0;i<values.length;i++) offer.put(Sheets.COLUMNS[i],values[i]);
    offer.put("기관할인기준","10/15");
    if (!value(r,"공급업체명").isEmpty()) offer.put("업체명",value(r,"공급업체명"));
    String supply=value(r,base?"하위상품공급단가":"옵션공급단가");
    if (!supply.isEmpty()) offer.put("공급단가",supply);
    ShippingPolicy.copyToOffer(r,offer);
    return offer;
  }
}
