package demo.service;

import demo.model.Problem;

import static demo.service.StaffAccess.Action.*;
import static demo.service.Intake.check;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import demo.model.SessionIdentity;
import java.io.*;
import java.time.*;
import java.util.*;
import java.util.zip.*;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.transaction.annotation.*;
import org.springframework.stereotype.Service;
import demo.model.Upload;

@Service
public class DailyCatalog {
  private final Common c;
  private final Catalog catalog;
  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
  private static final TypeReference<Map<String,String>> RAW = new TypeReference<>() {};

  DailyCatalog(Common c, Catalog catalog) { this.c=c; this.catalog=catalog; }

  record Stored(int row, String json) {}
  record Write(int row, Map<String,String> data) {}
  record Plan(List<Write> inserts, List<Write> updates, List<JsonNode> offers) {}
  record Source(long generation, String name, String digest) {}

  private Source source(boolean lock) {
    return c.db.query("select generation,file_name,digest from product_reference_source where id=1"+(lock?" for update":""),
        (rs,n)->new Source(rs.getLong(1),rs.getString(2),rs.getString(3))).stream().findFirst().orElse(new Source(0,"",""));
  }

  private Map<String,Stored> references() {
    Map<String,Stored> result = new HashMap<>();
    c.db.query("select source_row,payload from product_reference", (RowCallbackHandler)rs -> {
      String json=rs.getString(2);
      var r=c.read(json);
      String key=r.path("원상품번호").asText()+"-"+r.path("하위상품번호").asText()+"/"+
          (r.path("행구분").asText().equals("OPTION")?r.path("하위상품옵션번호").asText():r.path("행구분").asText());
      check(result.put(key,new Stored(rs.getInt(1),json))==null,"기존 원본에 중복 식별자가 있습니다");
    });
    return result;
  }

  private static void sample(List<Object> examples, String type, String key, String name, Collection<String> fields) {
    if (examples.size()<50) examples.add(Map.of("type",type,"key",key,"name",name,"fields",fields));
  }

  @Transactional(isolation=Isolation.REPEATABLE_READ, rollbackFor=Exception.class)
  public Object preview(Upload file, SessionIdentity session) throws IOException {
    String actor=c.require(session,CATALOG_EDIT);
    String name=Objects.toString(file.filename(),"").replace('\\','/');
    name=name.substring(name.lastIndexOf('/')+1);
    check(name.toLowerCase(Locale.ROOT).endsWith(".csv") && name.length()<=255,"상품목록 CSV를 선택하세요");
    var active=c.active(false);
    var source=source(false);
    var refs=references();
    int[] next={refs.values().stream().mapToInt(Stored::row).max().orElse(0)};
    var inserts=new ArrayList<Write>();
    var updates=new ArrayList<Write>();
    var seen=new HashSet<String>();
    var examples=new ArrayList<Object>();
    var offers=new LinkedHashMap<String,JsonNode>();
    Map<String,String> managed=new HashMap<>();
    for (var offer : catalog.offers(active.get("batch_id"))) {
      String offerKey=Catalog.key(offer);
      offers.put(offerKey,offer);
      if (offer.path("대표링크").asText().startsWith("https://www.jnmall.kr/product/")) {
        String key=Sheets.link(offer.path("대표링크").asText())+"/"+offer.path("옵션조합코드").asText();
        managed.put(key,offerKey);
      }
    }
    byte[] bytes=file.bytes();
    LocalDate day=LocalDate.now(SEOUL);
    var publishCounts=new LinkedHashMap<String,Integer>();
    DailyProductCsv.read(bytes,(row,line)->{
      String key=DailyProductCsv.key(row);
      check(seen.add(key),line+"행 상품·옵션 식별자 중복 "+key);
      Stored before=refs.remove(key);
      if (before==null) {
        inserts.add(new Write(++next[0],row));
        sample(examples,"원본 신규",key,row.get("상품명"),List.of());
      } else {
        var old=c.read(before.json());
        ShippingPolicy.retainOmittedColumns(row,old);
        var fields=new ArrayList<String>();
        for (var entry:row.entrySet())
          if (!Objects.equals(old.path(entry.getKey()).asText(""),Objects.toString(entry.getValue(),""))) fields.add(entry.getKey());
        if (!fields.isEmpty()) {
          var merged=c.mapper.convertValue(old,RAW);
          merged.putAll(row);
          updates.add(new Write(before.row(),merged));
          sample(examples,"원본 변경",key,row.get("상품명"),fields);
        }
      }
      String oldKey=managed.remove(key);
      JsonNode previous=oldKey==null?null:offers.get(oldKey);
      Map<String,String> desired;
      try { desired=DailyProductCsv.offer(row,day); }
      catch (NumberFormatException bad) { throw new Problem(422,"CSV 숫자 형식 확인",line+"행 "+key); }
      if (desired==null) {
        stop(offers,oldKey,previous,publishCounts);
        return;
      }
      ObjectNode updated=c.mapper.valueToTree(desired);
      String newKey=Catalog.key(updated);
      if (previous!=null) {
        var comparable=(ObjectNode)previous.deepCopy();
        comparable.remove("_row");
        if (comparable.equals(updated)) return;
        offers.remove(oldKey);
      }
      check(offers.putIfAbsent(newKey,updated)==null,line+"행 게시 상품·옵션 코드 중복 "+newKey);
      publishCounts.merge(previous==null?"added":"updated",1,Integer::sum);
    });
    // A complete daily extract owns only imported product identities, not independent Excel rows.
    refs.forEach((key,r)->{
      String oldKey=managed.get(key);
      if (oldKey!=null) stop(offers,oldKey,offers.get(oldKey),publishCounts);
      sample(examples,"원본 보존 · 파일 누락",key,c.read(r.json()).path("상품명").asText(),List.of());
    });
    var productIdentity = new HashMap<String,List<String>>();
    for (var offer : offers.values()) {
      if (!offer.path("판매상태").asText().equals("판매")) continue;
      String product=offer.path("상품코드").asText();
      var identity=List.of(offer.path("대표링크").asText(),offer.path("공급업체코드").asText(),offer.path("상품명").asText());
      var prior=productIdentity.putIfAbsent(product,identity);
      check(prior==null || prior.equals(identity),"중복 상품코드의 상품 정보 불일치 "+product);
    }
    int count=seen.size();
    Map<String,Object> summary=Map.of("rows",count,"added",inserts.size(),"updated",updates.size(),
        "unchanged",count-inserts.size()-updates.size(),"missing",refs.size(),"stored",count+refs.size(),
        "offersAdded",publishCounts.getOrDefault("added",0),"offersUpdated",publishCounts.getOrDefault("updated",0),
        "offersStopped",publishCounts.getOrDefault("stopped",0));
    String digest=Common.hash(bytes);
    boolean needed=!inserts.isEmpty() || !updates.isEmpty() || !publishCounts.isEmpty() || !source.digest.equals(digest) || !source.name.equals(name);
    String id="";
    if (needed) {
      id=Common.id();
      var plan=new Plan(inserts,updates,publishCounts.isEmpty()?List.of():new ArrayList<>(offers.values()));
      var buffer=new ByteArrayOutputStream();
      try(var gzip=new GZIPOutputStream(buffer)){c.mapper.writeValue(gzip,plan);}
      c.db.update("insert into daily_catalog_import(id,base_rev,base_generation,file_name,digest,business_day,summary,pending) values(?,?,?,?,?,?,?,?)",
          id,active.get("revision"),source.generation,name,digest,day,c.json(summary),buffer.toByteArray());
      c.event("CSV 비교",actor,id);
    }
    return Map.of("id",id,"file",name,"summary",summary,"examples",examples,"mode","모의 처리");
  }

  private static void stop(Map<String,JsonNode> offers,String key,JsonNode previous,Map<String,Integer> counts) {
    if (previous==null || previous.path("판매상태").asText().equals("중지")) return;
    ObjectNode stopped=previous.deepCopy();
    stopped.put("판매상태","중지");
    offers.put(key,stopped);
    counts.merge("stopped",1,Integer::sum);
  }

  @Transactional(rollbackFor=Exception.class)
  public Object apply(String id,SessionIdentity session) throws IOException {
    String actor=c.require(session,PUBLISH);
    var active=c.active(true);
    var found=c.db.queryForList("select * from daily_catalog_import where id=? for update",id);
    if(found.isEmpty()) throw new Problem(404,"CSV 비교 내역 없음","");
    var entry=found.get(0);
    var summary=c.read((String)entry.get("summary"));
    if(entry.get("applied_at")!=null) return summary;
    var source=source(true);
    if(!entry.get("base_rev").equals(active.get("revision")) || ((Number)entry.get("base_generation")).longValue()!=source.generation
        || !entry.get("business_day").toString().equals(LocalDate.now(SEOUL).toString()))
      throw new Problem(409,"상품 비교 기준이 변경되었습니다","CSV를 다시 비교하세요");
    Plan plan;
    try(var gzip=new GZIPInputStream(new ByteArrayInputStream((byte[])entry.get("pending")))){plan=c.mapper.readValue(gzip,Plan.class);}
    writeRows(plan.inserts,true);
    writeRows(plan.updates,false);
    if(!plan.offers.isEmpty()) {
      String batch=Common.id();
      c.db.update("insert into batch values(?,?,?,?,?,?,?)",batch,active.get("revision"),entry.get("digest"),
          c.json(plan.offers),"[]",actor,Common.now());
      catalog.publishBatch(batch,actor);
    }
    if(source.generation==0 && source.digest.isEmpty())
      c.db.update("insert into product_reference_source(id,file_name,digest,row_count,generation) values(1,?,?,?,1)",
          entry.get("file_name"),entry.get("digest"),summary.path("stored").asInt());
    else c.db.update("update product_reference_source set file_name=?,digest=?,row_count=?,generation=generation+1 where id=1",
          entry.get("file_name"),entry.get("digest"),summary.path("stored").asInt());
    c.db.update("update daily_catalog_import set applied_at=?,pending=null where id=?",Common.now(),id);
    c.event("CSV 변경 반영",actor,id);
    return summary;
  }

  private void writeRows(List<Write> rows,boolean insert) {
    String sql=insert?"insert into product_reference(master_no,master_code,sub_no,sub_code,product_name,payload,source_row) values(?,?,?,?,?,?,?)"
        :"update product_reference set master_no=?,master_code=?,sub_no=?,sub_code=?,product_name=?,payload=? where source_row=?";
    c.db.batchUpdate(sql,rows,500,(ps,w)->{
      int col=0;
      for(String field:List.of("원상품번호","원상품코드","하위상품번호","하위상품코드","상품명")) ps.setString(++col,w.data.get(field));
      ps.setString(6,c.json(w.data)); ps.setInt(7,w.row);
    });
  }
}
