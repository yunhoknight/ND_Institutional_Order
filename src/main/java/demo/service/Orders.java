package demo.service;

import demo.model.OrderRequest;

import demo.repository.OrderRepository;
import demo.model.OrderStatistics;

import demo.model.Problem;

import static demo.service.StaffAccess.Action.*;

import static demo.service.Common.*;
import static demo.service.Intake.*;

import demo.model.SessionIdentity;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.*;
import java.util.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.transaction.annotation.*;
import org.springframework.stereotype.Service;
import demo.model.Upload;

@Service
public class Orders {
  static final String[] ITEMS = {
    "상품행키", "상품코드", "상품명", "옵션조합코드", "옵션명/값", "공급업체코드", "과세구분", "판매단가", "할인단가", "수량"
  };
  static final String[] DEST = {"배송지키", "수령인", "연락처", "우편번호", "기본주소", "상세주소", "배송요청"};
  static final String[] MATCH = {"상품행키", "배송지키", "수량"};
  private final OrderRepository repository;
  final Common c;
  final Intake intake;

  Orders(Common c, Intake intake, OrderRepository repository) {
    this.repository = repository;
    this.c = c;
    this.intake = intake;
  }

  private Map<String, String> assignees() {
    Map<String, String> names = new LinkedHashMap<>();
    c.db.query(
        "select username, display_name from staff_account where enabled=true"
            + " and account_role <> 'uploader' order by display_name, username",
        rs -> { names.put(rs.getString("username"), rs.getString("display_name")); });
    return names;
  }

  public record Manual(
      List<Map<String, String>> items,
      List<Map<String, String>> destinations,
      List<Map<String, String>> matches) {}

  public record Create(OrderRequest.Buyer buyer, Manual manual, String previewId) {}

  public record Edit(int version, List<Map<String, String>> matches, String assignee, String supplier, Map<String,OrderRequest.Address> destinations,
      List<FeeEdit> fees) {}

  public record FeeEdit(String item, String destination, Long base, Long extra) {}
  private record Pair(String item, String destination) {}
  public record Allocation(String item_key, String dest_key, int qty, Long base_fee, Long extra_fee,
      ShippingPolicy.Estimate estimate) {
    public long base() { return base_fee != null ? base_fee : estimate.base() == null ? 0 : estimate.base(); }
    public long extra() { return extra_fee != null ? extra_fee : estimate.extra() == null ? 0 : estimate.extra(); }
  }

  List<Allocation> allocations(String id) {
    return c.db.query("""
        select a.*, i.snapshot, d.details from allocation a
        join order_item i on i.order_id=a.order_id and i.item_key=a.item_key
        join destination d on d.order_id=a.order_id and d.dest_key=a.dest_key
        where a.order_id=? order by a.item_key,a.dest_key
        """, (rs, n) -> {
      var address = c.read(rs.getString("details"));
      var area = PostalCodes.shippingArea(address.path("zip").asText(), address.path("address").asText());
      int qty = rs.getInt("qty");
      return new Allocation(rs.getString("item_key"), rs.getString("dest_key"), qty,
          rs.getObject("base_fee", Long.class), rs.getObject("extra_fee", Long.class),
          ShippingPolicy.estimate(c.read(rs.getString("snapshot")), qty, area));
    }, id);
  }

  record Fees(long base, long extra) {
    long total() { return base + extra; }
    Fees plus(Fees other) { return new Fees(base + other.base, extra + other.extra); }
    static Fees sum(Map<String,Fees> amounts) {
      return amounts.values().stream().reduce(new Fees(0,0), Fees::plus);
    }
  }

  Map<String,Fees> itemFees(String id) {
    var result = new HashMap<String,Fees>();
    for (var row : allocations(id))
      result.merge(row.item_key(), new Fees(row.base(), row.extra()), Fees::plus);
    return result;
  }

  private void updateFees(String id, List<FeeEdit> edits) {
    var seen = new HashSet<Pair>();
    check(!edits.isEmpty(), "수정할 배송비가 없습니다");
    for (var f : edits) {
      check(f != null && seen.add(new Pair(f.item, f.destination))
          && (f.base == null || f.base >= 0 && f.base <= 100000000)
          && (f.extra == null || f.extra >= 0 && f.extra <= 100000000), "배송 배정과 배송비를 확인하세요");
      check(c.db.update("update allocation set base_fee=?,extra_fee=? where order_id=? and item_key=? and dest_key=?",
          f.base, f.extra, id, f.item, f.destination) == 1, "배송 배정을 확인하세요");
    }
    check(Fees.sum(itemFees(id)).total() <= 100000000, "배송비 합계는 1억원 이하여야 합니다");
  }

  public OrderStatistics statistics(SessionIdentity session) {
    c.require(session, ORDER_READ);
    return repository.statistics();
  }

  public List<Map<String, Object>> list(Map<String, String> q, SessionIdentity session) {
    var account = c.access.requireAccount(session, ORDER_READ);
    switch (q.getOrDefault("work", "")) {
      case "payments" -> c.require(session, COMPLETE_PAYMENT);
      case "purchases" -> c.require(session, DOWNLOAD_ORDER);
    }
    return repository.list(q, account.actions().contains(READ_QUOTE), account.actions().contains(COMPLETE_PAYMENT));
  }

  Map<String, Object> header(String id, boolean lock) {
    var l =
        c.db.queryForList(
            "select * from request_order where id=?" + (lock ? " for update" : ""), id);
    if (l.isEmpty()) throw new Problem(404, "주문 없음", "");
    var h = l.get(0);
    h.remove("scope_id");
    h.put("overview", c.read((String) h.get("overview")));
    return h;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Object detail(String id, SessionIdentity s) {
    c.require(s, ORDER_READ);
    var h = header(id, false);
    for (var pair :
        Map.of("order_item", "snapshot", "destination", "details", "intake_row", "original")
            .entrySet()) {
      String sort = pair.getKey().equals("intake_row") ? "position_no" : "2";
      var rows =
          c.db.queryForList(
              "select * from " + pair.getKey() + " where order_id=? order by " + sort, id);
      rows.forEach(row -> row.put(pair.getValue(), c.read((String) row.get(pair.getValue()))));
      if (pair.getKey().equals("order_item")) addSupplierNames(rows);
      h.put(pair.getKey(), rows);
    }
    h.put("allocation", allocations(id));
    h.put("checks", c.db.queryForList("select * from supplier_check where order_id=?", id));
    h.put(
        "balance",
        c.db.queryForList(
            """
select i.item_key, i.qty as ordered_qty, coalesce(sum(a.qty),0) as allocated_qty,
       i.qty-coalesce(sum(a.qty),0) as remaining_qty
from order_item i left join allocation a on a.order_id=i.order_id and a.item_key=i.item_key
where i.order_id=? group by i.item_key,i.qty order by i.item_key""",
            id));
    var names = assignees();
    h.put("assignees", names.keySet());
    h.put("assigneeNames", names);
    var payments=c.db.queryForList("select payment_method,evidence_type,paid_amount,paid_by,paid_at,file_name from order_payment where order_id=?",id);
    if (!payments.isEmpty()) h.put("payment",payments.get(0));
    if (BulkOrder.CONFIRMED.equals(h.get("state_label")))
      h.put("confirmation",c.db.queryForMap("select confirmed_by,confirmed_at,shipping_total,gross_total,payment_method,discount_rate from confirmed_order_export where order_id=?",id));
    return h;
  }

  private void addSupplierNames(List<Map<String, Object>> items) {
    Map<String, String> names = new HashMap<>();
    Set<String> missingProducts = new HashSet<>();
    for (var item : items) {
      var snapshot = (JsonNode) item.get("snapshot");
      item.put("shipping", ShippingPolicy.publicInfo(snapshot));
      String code = snapshot.path("공급업체코드").asText();
      String name = snapshot.path("업체명").asText("").strip();
      if (name.isEmpty()) name = snapshot.path("공급업체명").asText("").strip();
      if (name.isEmpty()) name = Sheets.demoSupplier(code, snapshot.path("대표링크").asText());
      if (!name.isEmpty()) names.putIfAbsent(code, name);
      else missingProducts.add(snapshot.path("상품코드").asText());
    }
    if (!missingProducts.isEmpty()) {
      String placeholders = String.join(",", Collections.nCopies(missingProducts.size(), "?"));
      c.db.query("select payload from product_reference where sub_code in (" + placeholders + ") order by source_row",
          (org.springframework.jdbc.core.RowCallbackHandler) rs -> {
            var source = c.read(rs.getString(1));
            String name = source.path("공급업체명").asText("").strip();
            if (!name.isEmpty()) names.putIfAbsent(source.path("공급업체번호").asText(), name);
          }, missingProducts.toArray());
    }
    for (var item : items) {
      var snapshot = (JsonNode) item.get("snapshot");
      item.put("supplier_name", names.getOrDefault(snapshot.path("공급업체코드").asText(), ""));
    }
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Object rollback(String id, int version, SessionIdentity session) {
    var h = header(id, true);
    if (((Number)h.get("edit_version")).intValue() != version) throw new Problem(409, "주문이 변경되었습니다. 다시 조회하세요", "");
    String state = (String)h.get("state_label");
    String actor;
    switch (state) {
      case "최종 확정" -> {
        actor = c.require(session, CONFIRM_ORDER);
        if (!c.db.queryForList("select order_id from order_payment where order_id=?", String.class, id).isEmpty()) {
          c.db.update("delete from confirmed_item_price where order_id=?", id);
          c.db.update("delete from confirmed_order_export where order_id=?", id);
          state = "결제완료";
        } else throw new Problem(409, "이전 절차로 확정한 주문은 되돌릴 수 없습니다", "");
      }
      case "결제완료" -> {
        actor = c.require(session, COMPLETE_PAYMENT);
        c.db.update("delete from order_payment where order_id=?", id);
        state = "견적 확정";
      }
      case "견적 확정" -> {
        actor = c.require(session, PRICE_QUOTE);
        c.db.update("update order_item set quote_base_fee=null,quote_extra_fee=null where order_id=?", id);
        c.db.update("update request_order set quote_rate=null,quote_custom_rate=null,quote_fixed_discount=null,quote_total=null,quote_issued=null,quote_valid_until=null,quote_shipping=0,quote_base_fee=null where id=?", id);
        state = "담당자 확인대기";
      }
      default -> throw new Problem(409, "이전 단계가 없습니다", "");
    }
    c.db.update("update request_order set state_label=?,edit_version=edit_version+1 where id=?", state, id);
    c.event("주문 이전 단계로 되돌림: " + state, actor, id);
    return detail(id, session);
  }

  public byte[] example(SessionIdentity s) throws Exception {
    c.require(s, CREATE_ORDER);
    try (var w = new XSSFWorkbook();
        var out = new ByteArrayOutputStream()) {
      Sheets.sheet(
          w,
          "상품",
          ITEMS,
          new String[][] {
            {"I1", "001", "가상 배", "01", "소", "S01", "면세", "10000", "9000", "10"},
            {"I2", "001", "가상 배", "01", "소", "S01", "면세", "10000", "8500", "2"}
          });
      Sheets.sheet(
          w,
          "배송지",
          DEST,
          new String[][] {
            {"D1", "가상 하나", "01000000000", "01234", "가상로 1", "", ""},
            {"D2", "가상 둘", "01000000000", "01235", "가상로 2", "", ""},
            {"D3", "가상 셋", "01000000000", "01236", "가상로 3", "", ""}
          });
      Sheets.sheet(
          w, "배정", MATCH, new String[][] {{"I1", "D1", "3"}, {"I1", "D2", "7"}, {"I2", "D3", "2"}});
      w.write(out);
      return out.toByteArray();
    }
  }

  List<Match> matches(List<Map<String, String>> raw, Set<String> items, Set<String> dest) {
    check(raw != null && raw.size() <= 2000, "배정 행 수");
    var result = new ArrayList<Match>();
    var pairs = new HashSet<List<String>>();
    for (var m : raw) {
      String a = m.get("상품행키"), b = m.get("배송지키");
      check(items.contains(a) && dest.contains(b), "배정의 상품행키·배송지키");
      check(pairs.add(List.of(a, b)), "배정 중복");
      result.add(new Match(a, b, qty(m, "수량")));
    }
    return result;
  }

  int qty(Map<String, String> r, String field) {
    try {
      return (int) Sheets.number(r.get(field), 1, 100000);
    } catch (Exception e) {
      throw new Problem(422, "수량 오류", r.getOrDefault("_row", "") + "행 " + field);
    }
  }

  long amount(Map<String, String> r, String field, long max) {
    try {
      return Sheets.number(r.get(field), 1, max);
    } catch (Exception e) {
      throw new Problem(422, "단가 오류", r.getOrDefault("_row", "") + "행 " + field);
    }
  }

  Draft draft(Manual raw) {
    check(
        raw != null
            && raw.items != null
            && raw.destinations != null
            && !raw.items.isEmpty()
            && !raw.destinations.isEmpty()
            && raw.items.size() <= 2000
            && raw.destinations.size() <= 2000,
        "상품·배송지 행 수");
    var items = new ArrayList<Item>();
    var dests = new ArrayList<Dest>();
    var ik = new HashSet<String>();
    var dk = new HashSet<String>();
    long sale = 0, disc = 0;
    for (var r : raw.items) {
      for (String f : ITEMS)
        if (!f.equals("옵션명/값")) required(r.get(f), 80, r.getOrDefault("_row", "") + "행 " + f);
      String k = r.get("상품행키");
      check(ik.add(k), "중복 상품행키 " + k);
      check(List.of("과세", "면세").contains(r.get("과세구분")), "과세구분");
      int n = qty(r, "수량");
      long a = amount(r, "판매단가", 100000000), b = amount(r, "할인단가", a);
      sale += a * n;
      disc += b * n;
      items.add(new Item(k, c.mapper.valueToTree(r), n));
    }
    for (var r : raw.destinations) {
      String k = r.get("배송지키");
      required(k, 80, "배송지키");
      check(dk.add(k), "중복 배송지키 " + k);
      var d =
          new OrderRequest.Address(
              r.get("수령인"),
              r.get("연락처"),
              r.get("우편번호"),
              r.get("기본주소"),
              r.get("상세주소"),
              r.get("배송요청"));
      address(d, k);
      dests.add(new Dest(k, d));
    }
    var matches = matches(raw.matches, ik, dk);
    for (var i : items) {
      int diff =
          i.qty()
              - matches.stream().filter(m -> m.item().equals(i.key())).mapToInt(Match::qty).sum();
      check(diff == 0, i.key() + " 배정 차이 " + diff);
    }
    return new Draft(items, dests, matches, List.of(raw), sale, disc);
  }

  public Object preview(Upload file, SessionIdentity s) throws Exception {
    c.require(s, CREATE_ORDER);
    check(file.size() <= 3L * 1024 * 1024, "주문 엑셀은 3MB 이하로 선택하세요");
    List<String> errors = new ArrayList<>();
    Manual raw = null;
    byte[] bytes = file.bytes();
    try (var w = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
      raw =
          new Manual(
              Sheets.read(w.getSheet("상품"), ITEMS, errors),
              Sheets.read(w.getSheet("배송지"), DEST, errors),
              Sheets.read(w.getSheet("배정"), MATCH, errors));
      if (errors.isEmpty()) draft(raw);
    } catch (Problem e) {
      errors.add(e.code + " " + e.details);
    } catch (Exception e) {
      errors.add("엑셀 형식을 확인하세요");
    }
    String id = id(), digest = hash(bytes);
    int prior =
        c.db.queryForObject(
            "select count(*) from import_preview where digest=? and scope_id=?",
            Integer.class,
            digest,
            s.scope());
    c.db.update(
        "insert into import_preview values(?,?,?,?,?)",
        id,
        s.scope(),
        digest,
        c.json(raw),
        c.json(errors));
    return Map.of(
        "id", id, "errors", errors, "duplicate", prior > 0, "manual", raw == null ? "" : raw);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Object create(
      Create req, String key, SessionIdentity s)
      throws Exception {
    c.require(s, CREATE_ORDER);
    c.active(true);
    String scope = s.scope(), channel = "관리자 수기";
    Manual raw = req.manual;
    if (req.previewId != null && !req.previewId.isBlank()) {
      var rows =
          c.db.queryForList(
              "select * from import_preview where id=? and scope_id=?", req.previewId, scope);
      check(!rows.isEmpty(), "미리보기 없음");
      var p = rows.get(0);
      check(c.read((String) p.get("errors")).isEmpty(), "파일 오류");
      raw = c.mapper.readValue((String) p.get("payload"), Manual.class);
      channel = "관리자 엑셀";
      key = req.previewId;
    }
    String dig = intake.digest(req);
    var old = intake.previous(scope, key, dig);
    if (old != null) return old;
    buyer(req.buyer);
    return intake.save(scope, channel, req.buyer, draft(raw), 0, key, dig);
  }

  void applyDelivery(String id, Set<String> items, List<Map<String,String>> allocations, Map<String,OrderRequest.Address> destinations) {
    var destKeys=new HashSet<>(c.db.queryForList("select dest_key from destination where order_id=?",String.class,id));
    if (destinations!=null) {
      check(destKeys.containsAll(destinations.keySet()),"주문 배송지 확인");
      for(var entry:destinations.entrySet()) {
        Intake.address(entry.getValue(),entry.getKey());
        c.db.update("update destination set details=? where order_id=? and dest_key=?",c.json(entry.getValue()),id,entry.getKey());
      }
    }
    if (allocations!=null) {
      var matches=matches(allocations,items,destKeys);
      var previous = new HashMap<Pair,Allocation>();
      for (var row : allocations(id)) previous.put(new Pair(row.item_key, row.dest_key), row);
      c.db.update("delete from allocation where order_id=?",id);
      for (var m : matches) {
        var row = previous.get(new Pair(m.item(),m.dest()));
        c.db.update("insert into allocation(order_id,item_key,dest_key,qty,base_fee,extra_fee) values(?,?,?,?,?,?)",
            id,m.item(),m.dest(),m.qty(),row == null ? null : row.base_fee,row == null ? null : row.extra_fee);
      }
    }
  }

  @Transactional
  public Object edit(String id, Edit edit, SessionIdentity s) {
    String actor = c.require(s, ORDER_READ);
    check(edit.fees != null || edit.matches != null || edit.destinations != null || edit.assignee != null || edit.supplier != null,"변경할 항목");
    if (edit.matches != null || edit.destinations != null || edit.assignee != null) c.require(s, ALLOCATE);
    if (edit.supplier != null) c.require(s, VERIFY_SUPPLIER);
    var h = header(id, true);
    if (BulkOrder.CONFIRMED.equals(h.get("state_label"))) throw new Problem(409,"최종 확정한 주문은 변경할 수 없습니다","");
    if (((Number) h.get("edit_version")).intValue() != edit.version)
      throw new Problem(409, "수정 버전 충돌", "상세를 다시 여세요");
    if (edit.fees != null) {
      c.require(s, PRICE_QUOTE);
      check(h.get("quote_issued") == null && !Payment.PAID.equals(h.get("state_label")),
          "견적 확정 이전 단계에서 배송비를 수정하세요");
      updateFees(id, edit.fees);
    }
    if (edit.matches != null || edit.destinations != null) {
      check(Payment.PAID.equals(h.get("state_label")), "결제완료 후 발주관리에서 배정을 변경하세요");
      var items =
          new HashSet<>(
              c.db.queryForList(
                  "select item_key from order_item where order_id=?", String.class, id));
      applyDelivery(id,items,edit.matches,edit.destinations);
    }
    if (edit.supplier != null) {
      boolean exists =
          c
              .db
              .queryForList("select snapshot from order_item where order_id=?", String.class, id)
              .stream()
              .map(c::read)
              .anyMatch(r -> edit.supplier.equals(r.path("공급업체코드").asText()));
      check(exists, "해당 주문의 업체만 확인 가능");
      c.db.update("delete from supplier_check where order_id=? and supplier=?", id, edit.supplier);
      c.db.update("insert into supplier_check values(?,?,?,?)", id, edit.supplier, actor, now());
    }
    if (edit.assignee != null) {
      check(("미배정".equals(edit.assignee) || assignees().containsKey(edit.assignee)), "담당자");
      c.db.update("update request_order set assignee=? where id=?", edit.assignee, id);
    }
    c.db.update("update request_order set edit_version=edit_version+1 where id=?", id);
    c.event(edit.fees == null ? "주문 상세 변경" : "배정별 배송비 변경", actor, id);
    return detail(id, s);
  }
}
