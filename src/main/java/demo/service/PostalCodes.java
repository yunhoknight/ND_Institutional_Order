package demo.service;

import demo.model.Problem;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class PostalCodes {
  private static final Pattern ADDRESS = Pattern.compile(
      "(?:^|\\s)([^\\s,()]+(?:로|길|동|리|가))\\s+(?:(지하|산)\\s*)?(\\d{1,5})(?:-(\\d{1,5}))?(?=$|[\\s,(]|번지)");
  private static final Map<String,String> PROVINCES = Map.ofEntries(
      Map.entry("서울","서울특별시"), Map.entry("부산","부산광역시"), Map.entry("대구","대구광역시"),
      Map.entry("서울시","서울특별시"), Map.entry("부산시","부산광역시"), Map.entry("대구시","대구광역시"),
      Map.entry("인천시","인천광역시"), Map.entry("대전시","대전광역시"), Map.entry("울산시","울산광역시"),
      Map.entry("세종시","세종특별자치시"),
      Map.entry("인천","인천광역시"), Map.entry("광주","광주광역시"), Map.entry("대전","대전광역시"),
      Map.entry("울산","울산광역시"), Map.entry("세종","세종특별자치시"), Map.entry("경기","경기도"),
      Map.entry("강원","강원특별자치도"), Map.entry("강원도","강원특별자치도"),
      Map.entry("충북","충청북도"), Map.entry("충남","충청남도"), Map.entry("경북","경상북도"),
      Map.entry("경남","경상남도"), Map.entry("전남","전라남도"), Map.entry("전북","전북특별자치도"),
      Map.entry("전라북도","전북특별자치도"), Map.entry("제주","제주특별자치도"), Map.entry("제주도","제주특별자치도"));
  final Path index;
  private static final ShippingAreas shippingAreas = new ShippingAreas();

  static String shippingArea(String zip, String address) {
    var street = ADDRESS.matcher(address.strip().replace(',', ' ').replaceAll("\\s+", " "));
    return shippingAreas.lookup(zip, street.find() ? street : null);
  }

  PostalCodes(@Value("${demo.postal-index:.local/postal/addresses.sqlite}") String file) {
    index=Path.of(file).toAbsolutePath();
  }

  public record Input(String zip, String address) {}
  public record Result(String status, String message, String suggested, boolean error, String shippingArea) {
    Result(String status,String message,String suggested,boolean error) {
      this(status,message,suggested,error,"UNKNOWN");
    }
  }

  public List<Result> inspect(List<Input> rows) {
    Intake.check(rows!=null && !rows.isEmpty() && rows.size()<=500,"배송지는 한 번에 1~500행까지 확인합니다");
    for (var row:rows) Intake.check(row!=null && row.zip()!=null && row.zip().length()<=30
        && row.address()!=null && row.address().length()<=250,"우편번호·기본주소 길이를 확인하세요");
    if (!Files.isRegularFile(index)) return rows.stream().map(row -> format(row.zip())
        ? new Result("unavailable","주소 자료 미설치 · 우편번호 형식만 확인했습니다.","",false)
        : invalid("")).toList();
    try (var db=DriverManager.getConnection("jdbc:sqlite:"+index.toUri().toASCIIString()+"?mode=ro");
         var exists=db.prepareStatement("select 1 from postcode where zip=?");
         var address=db.prepareStatement("""
             select distinct a.province,a.district,a.town,p.zip from area a join point p on p.area_id=a.id
             where a.name=? and a.kind=? and p.flag=? and p.major=? and p.minor=?""")) {
      Map<Input,Result> cache=new HashMap<>();
      List<Result> results=new ArrayList<>();
      for (var row:rows) {
        var result=cache.get(row);
        if (result==null) {
          result=checkRow(row,exists,address);
          cache.put(row,result);
        }
        results.add(result);
      }
      return results;
    } catch (SQLException failure) {
      throw new Problem(503,"우편번호 검수 자료를 열 수 없습니다","잠시 후 다시 시도하세요");
    }
  }

  private static boolean format(String zip) { return zip.matches("[0-9]{5}"); }
  private static Result invalid(String suggestion) {
    return new Result("format","우편번호를 숫자 5자리로 입력하세요.",suggestion,true);
  }

  private Result checkRow(Input row, PreparedStatement exists, PreparedStatement query) throws SQLException {
    String text=row.address().strip().replace(',',' ').replaceAll("\\s+"," ");
    var match=ADDRESS.matcher(text);
    boolean found=match.find();
    Set<String> candidates=found ? lookup(text,match,query) : Set.of();
    String suggestion=candidates.size()==1 ? candidates.iterator().next() : "";
    if (!format(row.zip())) return invalid(suggestion);
    exists.setString(1,row.zip());
    try (var r=exists.executeQuery()) {
      if (!r.next()) return new Result("unknown","주소 자료에 없는 우편번호입니다.",suggestion,true);
    }
    if (candidates.contains(row.zip())) return new Result("matched","주소와 우편번호가 일치합니다.","",false,shippingAreas.lookup(row.zip(),match));
    if (!suggestion.isEmpty()) return new Result("mismatch","기본주소와 우편번호가 다릅니다.",suggestion,true);
    return new Result("unverified",candidates.isEmpty() ? "등록된 우편번호입니다. 주소 일치는 확인되지 않았습니다."
        : "후보가 여러 개입니다. 시군구·읍면과 번지를 확인하세요.","",false,
        text.isEmpty() ? shippingAreas.lookup(row.zip(),null) : "UNKNOWN");
  }

  private static Set<String> lookup(String text, java.util.regex.Matcher match, PreparedStatement query) throws SQLException {
    String street=match.group(1), prefix=text.substring(0,match.start(1)).strip();
    List<String> tokens=prefix.isEmpty() ? List.of() : Arrays.stream(prefix.split(" ")).map(t->PROVINCES.getOrDefault(t,t)).toList();
    boolean road=street.endsWith("길") || street.endsWith("로");
    String flag=match.group(2);
    if (flag!=null && !flag.equals(road?"지하":"산")) return Set.of();
    query.setString(1,street); query.setString(2,road?"road":"lot"); query.setInt(3,flag==null?0:1);
    query.setInt(4,Integer.parseInt(match.group(3))); query.setInt(5,match.group(4)==null?0:Integer.parseInt(match.group(4)));
    Set<String> candidates=new HashSet<>();
    try (var rows=query.executeQuery()) {
      while (rows.next()) {
        List<String> location=Arrays.asList((rows.getString(1)+" "+rows.getString(2)+" "+rows.getString(3)).strip().split("\\s+"));
        int pos=0;
        for (String part:location) if (pos<tokens.size() && part.equals(tokens.get(pos))) pos++;
        if (pos==tokens.size()) candidates.add(rows.getString(4));
      }
    }
    return candidates;
  }
}
