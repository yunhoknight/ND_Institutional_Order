package demo.service;

import demo.repository.OrderRepository;

import demo.model.Problem;

import static demo.service.Common.*;

import demo.model.OrderRequest;
import demo.model.OrderRequest.Address;
import demo.model.OrderRequest.Buyer;
import demo.model.OrderRequest.Line;
import com.fasterxml.jackson.databind.JsonNode;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import org.springframework.transaction.annotation.*;
import org.springframework.stereotype.Service;

@Service
public class Intake {
  private final OrderRepository repository;
  final Common c;
  final Catalog catalog;
  final PostalCodes postal;

  Intake(Common c, Catalog catalog, PostalCodes postal, OrderRepository repository) {
    this.repository = repository;
    this.c = c;
    this.catalog = catalog;
    this.postal = postal;
  }

  record Item(String key, JsonNode snapshot, int qty) {}

  record Dest(String key, Address data) {}

  record Match(String item, String dest, int qty) {}

  record Draft(
      List<Item> items,
      List<Dest> destinations,
      List<Match> matches,
      List<?> originals,
      long sale,
      long discount) {}

  static void check(boolean ok, String field) {
    if (!ok) throw new Problem(422, "입력값 확인", field);
  }

  static void required(String v, int max, String field) {
    check(v != null && !v.isBlank() && v.length() <= max, field);
  }

  static void phone(String v, String field) {
    check(
        v != null && v.matches("[0-9 +()-]{8,25}") && v.replaceAll("[^0-9]", "").length() >= 8,
        field);
  }

  static void buyer(Buyer b) {
    check(b != null, "기관 정보");
    required(b.org(), 150, "기관명");
    required(b.contact(), 100, "주문자");
    phone(b.phone(), "주문자 연락처");
    check(b.payment() != null && List.of("신용카드", "법인카드", "계좌이체", "기타").contains(b.payment()), "예정수단");
    if ("기타".equals(b.payment())) required(b.other(), 150, "기타 설명");
  }

  static void address(Address d, String field) {
    check(d != null, field + " 배송정보");
    required(d.name(), 100, field + " 수령인");
    phone(d.phone(), field + " 연락처");
    check(d.zip() != null && d.zip().matches("[0-9]{5}"), field + " 우편번호");
    required(d.address(), 250, field + " 기본주소");
  }

  Object previousOffer(Line l) {
    var batches =
        c.db.queryForList(
            "select batch_id from catalog_revision where revision=?", String.class, l.revision());
    if (batches.isEmpty()) return "이전 기준 없음";
    return catalog.options(batches.get(0), Sheets.link(l.link())).stream()
        .filter(r -> l.option().equals(r.path("옵션조합코드").asText()))
        .map(Catalog::publicOffer)
        .map(x -> (Object) x)
        .findFirst()
        .orElse("미등록");
  }

  Draft prepare(OrderRequest req, Map<String, Object> active) {
    buyer(req.buyer());
    check(req.rows() != null && !req.rows().isEmpty() && req.rows().size() <= 500, "1~500개 행");
    long revision = ((Number) active.get("revision")).longValue();
    var items = new LinkedHashMap<String, Item>();
    var dest = new ArrayList<Dest>();
    var matches = new ArrayList<Match>();
    var originals = new ArrayList<Object>();
    var ids = new HashSet<String>();
    long sale = 0, discount = 0;
    for (Line l : req.rows()) {
      check(l != null, "빈 행");
      required(l.id(), 80, "행 ID");
      check(ids.add(l.id()), "중복 행 " + l.id());
      address(l.delivery(), (dest.size()+1)+"행");
      check(l.qty() > 0 && l.qty() <= 100000, l.id() + " 수량");
      required(l.option(), 80, l.id() + " 옵션");
      var r = catalog.options(active.get("batch_id"), Sheets.link(l.link())).stream()
          .filter(row -> l.option().equals(row.path("옵션조합코드").asText())).findFirst().orElse(null);
      if (l.revision() != revision)
        throw new Problem(
            409,
            "가격 버전 변경",
            Map.of(
                "row",
                l.id(),
                "previous",
                previousOffer(l),
                "previousRevision",
                l.revision(),
                "revision",
                revision,
                "current",
                r == null ? "미등록" : Catalog.publicOffer(r)));
      check(r != null, l.id() + " 미등록 옵션");
      check("판매".equals(r.path("판매상태").asText()), l.id() + " " + r.path("판매상태").asText());
      check(r.path("할인단가").asLong() > 0, l.id() + " 할인단가 미확정");
      String key = Catalog.key(r);
      var prev = items.get(key);
      items.put(key, new Item(key, r, l.qty() + (prev == null ? 0 : prev.qty)));
      sale += r.path("판매단가").asLong() * l.qty();
      discount += r.path("할인단가").asLong() * l.qty();
      dest.add(new Dest(l.id(), l.delivery()));
      matches.add(new Match(key, l.id(), l.qty()));
      originals.add(Map.of("input", l, "snapshot", r, "revision", revision));
    }
    int total = items.values().stream().mapToInt(Item::qty).sum();
    for (var m : matches) {
      var item = items.get(m.item);
      var r = item.snapshot;
      int q =
          switch (r.path("적용범위").asText()) {
            case "배송행" -> m.qty;
            case "옵션합계" -> item.qty;
            default -> total;
          };
      check(
          q >= r.path("최소").asInt() && q <= r.path("최대").asInt() && q % r.path("단위").asInt() == 0,
          m.dest + " 수량 제한");
    }
    return new Draft(List.copyOf(items.values()), dest, matches, originals, sale, discount);
  }

  Object save(
      String scope, String channel, Buyer b, Draft d, long revision, String key, String digest) {
    String id = id(), time = now();
    int year = Instant.parse(time).atZone(ZoneId.of("Asia/Seoul")).getYear();
    int serial = repository.nextSerial(year);
    if (serial > 99999) throw new Problem(409, "해당 연도의 주문번호 발급 한도에 도달했습니다", year);
    String no = String.format(Locale.ROOT, "N%04d-%05d", year, serial);
    c.db.update(
        "insert into"
            + " request_order(id,order_no,scope_id,channel,org,contact,phone,overview,received,state_label,sale_total,discount_total,revision)"
            + " values(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        id,
        no,
        scope,
        channel,
        b.org(),
        b.contact(),
        b.phone(),
        c.json(b),
        time,
        "담당자 확인대기",
        d.sale,
        d.discount,
        revision);
    for (var x : d.items)
      c.db.update("insert into order_item(order_id,item_key,snapshot,qty) values(?,?,?,?)", id, x.key, c.json(x.snapshot), x.qty);
    for (var x : d.destinations)
      c.db.update("insert into destination values(?,?,?)", id, x.key, c.json(x.data));
    for (var x : d.matches)
      c.db.update("insert into allocation(order_id,item_key,dest_key,qty) values(?,?,?,?)", id, x.item, x.dest, x.qty);
    int i = 0;
    for (var row : d.originals)
      c.db.update("insert into intake_row values(?,?,?)", id, ++i, c.json(row));
    var result =
        Map.of(
            "id",
            id,
            "number",
            no,
            "received",
            time,
            "discount",
            d.discount,
            "sale",
            d.sale,
            "state",
            "담당자 확인대기",
            "mode",
            "모의 처리");
    c.db.update("insert into submission_key values(?,?,?,?)", scope, key, digest, c.json(result));
    c.event("접수", channel, id);
    return result;
  }

  String digest(Object req) {
    return hash(c.json(req).getBytes(StandardCharsets.UTF_8));
  }

  Object previous(String scope, String token, String digest) {
    check(token != null && token.matches("[A-Za-z0-9_-]{8,80}"), "접수키");
    var prev =
        c.db.queryForList(
            "select * from submission_key where scope_id=? and token=?", scope, token);
    if (prev.isEmpty()) return null;
    var k = prev.get(0);
    if (!digest.equals(k.get("digest"))) throw new Problem(409, "접수키 내용 충돌", "");
    return c.read((String) k.get("result_json"));
  }

  public Object validate(OrderRequest req) {
    var draft = prepare(req, c.active(false));
    checkPostcodes(req);
    return Map.of("sale", draft.sale, "discount", draft.discount);
  }

  public record Submission(boolean created, Object receipt) {}

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Submission submit(
      OrderRequest req, String key, String scope) {
    var active = c.active(true);
    String digest = digest(req);
    Object old = previous(scope, key, digest);
    if (old != null) return new Submission(false, old);
    var draft = prepare(req, active);
    checkPostcodes(req);
    Object receipt = save(scope, "소비자", req.buyer(), draft, ((Number) active.get("revision")).longValue(), key, digest);
    return new Submission(true, receipt);
  }

  private void checkPostcodes(OrderRequest req) {
    var checked=postal.inspect(req.rows().stream().map(l -> new PostalCodes.Input(l.delivery().zip(),l.delivery().address())).toList());
    for (int i=0;i<checked.size();i++) {
      var result=checked.get(i);
      if (result.error()) throw new Problem(422,"배송지 우편번호 확인",(i+1)+"행 · "+result.message()
          +(result.suggested().isEmpty()?"":" 추천 우편번호 "+result.suggested()));
    }
  }

  public record Lookup(String org, String phone) {}

  public Object status(Lookup lookup) {
    required(lookup.org(), 150, "기관명");
    phone(lookup.phone(), "담당자 연락처");
    return repository.status(lookup.org().strip(), lookup.phone().replaceAll("[^0-9]", ""));
  }

  public record ConsumerOrder(String org, String phone, String orderNo, Integer version, OrderRequest order) {}

  private Map<String, Object> consumerOrder(ConsumerOrder req, boolean lock) {
    required(req.org(), 150, "기관명");
    phone(req.phone(), "담당자 연락처");
    required(req.orderNo(), 45, "주문번호");
    var found = c.db.queryForList("select * from request_order where order_no=? and channel='소비자' and trim(org)=? and regexp_replace(phone, '[^0-9]', '')=?" + (lock ? " for update" : ""),
        req.orderNo(), req.org().strip(), req.phone().replaceAll("[^0-9]", ""));
    if (found.isEmpty()) throw new Problem(404, "주문 없음", "");
    var order = found.get(0);
    if (!"담당자 확인대기".equals(order.get("state_label")) || order.get("quote_issued") != null)
      throw new Problem(409, "담당자 확인 전 주문만 수정할 수 있습니다", "");
    return order;
  }

  @Transactional(readOnly = true)
  public Object consumerEditData(ConsumerOrder req) {
    var order = consumerOrder(req, false);
    var rows = c.db.queryForList("select original from intake_row where order_id=? order by position_no", String.class, order.get("id"));
    return Map.of("version", order.get("edit_version"), "buyer", c.read((String)order.get("overview")),
        "rows", rows.stream().map(x -> c.read(x).path("input")).toList());
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Object consumerEdit(ConsumerOrder req) {
    var active = c.active(true);
    var order = consumerOrder(req, true);
    if (req.version() == null || req.version() != ((Number)order.get("edit_version")).intValue())
      throw new Problem(409, "주문이 변경되었습니다. 다시 조회하세요", "");
    var draft = prepare(req.order(), active);
    checkPostcodes(req.order());
    String id = (String)order.get("id");
    c.db.update("delete from allocation where order_id=?", id);
    c.db.update("delete from supplier_check where order_id=?", id);
    c.db.update("delete from order_item where order_id=?", id);
    c.db.update("delete from destination where order_id=?", id);
    c.db.update("delete from intake_row where order_id=?", id);
    for (var x : draft.items) c.db.update("insert into order_item(order_id,item_key,snapshot,qty) values(?,?,?,?)", id, x.key, c.json(x.snapshot), x.qty);
    for (var x : draft.destinations) c.db.update("insert into destination values(?,?,?)", id, x.key, c.json(x.data));
    for (var x : draft.matches) c.db.update("insert into allocation(order_id,item_key,dest_key,qty) values(?,?,?,?)", id, x.item, x.dest, x.qty);
    int i=0;
    for (var x : draft.originals) c.db.update("insert into intake_row values(?,?,?)", id, ++i, c.json(x));
    var b = req.order().buyer();
    c.db.update("update request_order set org=?,contact=?,phone=?,overview=?,sale_total=?,discount_total=?,revision=?,edit_version=edit_version+1 where id=?",
        b.org(), b.contact(), b.phone(), c.json(b), draft.sale, draft.discount, active.get("revision"), id);
    c.event("소비자 주문 수정", "소비자", id);
    return Map.of("number", order.get("order_no"), "received", order.get("received"), "discount", draft.discount);
  }

  public Object receipt(String id, String scope) {
    return repository.receipt(id, scope).orElseThrow(() -> new Problem(404, "접수 내역 없음", ""));
  }
}
