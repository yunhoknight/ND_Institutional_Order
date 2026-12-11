package demo.service;

import demo.model.Problem;

import static demo.service.Intake.check;
import static demo.service.StaffAccess.Action.COMPLETE_PAYMENT;

import demo.model.SessionIdentity;
import java.io.IOException;
import java.util.*;
import demo.model.Download;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;
import demo.model.Upload;

@Service
public class Payment {
  static final String PAID = "결제완료";
  private final Common c;
  private final Orders orders;

  Payment(Common c, Orders orders) {
    this.c = c;
    this.orders = orders;
  }

  @Transactional(rollbackFor = Exception.class)
  public Object complete(
      String id,
      int version,
      String method,
      String evidence,
      Upload proof,
      SessionIdentity session)
      throws IOException {
    String actor = c.require(session, COMPLETE_PAYMENT);
    var order = orders.header(id, true);
    if (((Number) order.get("edit_version")).intValue() != version
        || PAID.equals(order.get("state_label"))
        || BulkOrder.CONFIRMED.equals(order.get("state_label")))
      throw new Problem(409, "주문 상태가 변경되었습니다", "다시 열어 확인하세요");
    check(order.get("quote_issued") != null, "견적 금액을 먼저 확정하세요");
    check(Set.of("신용카드", "계좌이체").contains(method), "결제수단은 신용카드 또는 계좌이체를 선택하세요");
    check(
        Set.of("", "세금계산서", "현금영수증").contains(evidence)
            && (evidence.isEmpty() || method.equals("계좌이체")),
        "증빙 종류");
    check(proof.size() > 0 && proof.size() <= 3L * 1024 * 1024, "결제증빙은 3MB 이하 파일을 선택하세요");
    String name = Objects.toString(proof.filename(), "").replace('\\', '/');
    name = name.substring(name.lastIndexOf('/') + 1);
    check(
        !name.isBlank() && name.length() <= 180 && name.chars().noneMatch(Character::isISOControl),
        "증빙 파일명");
    byte[] bytes = proof.bytes();
    String lower = name.toLowerCase(Locale.ROOT);
    String type;
    if (lower.endsWith(".pdf") && starts(bytes, 0x25, 0x50, 0x44, 0x46, 0x2d))
      type = "application/pdf";
    else if (lower.endsWith(".png") && starts(bytes, 137, 80, 78, 71, 13, 10, 26, 10))
      type = "image/png";
    else if ((lower.endsWith(".jpg") || lower.endsWith(".jpeg")) && starts(bytes, 255, 216, 255))
      type = "image/jpeg";
    else throw new Problem(422, "PDF, PNG, JPG 결제증빙을 선택하세요", "");
    long amount = ((Number) order.get("quote_shipping")).longValue();
    if (order.get("quote_total") instanceof Number total) amount = total.longValue();
    else for (var item : QuotePricing.items(c,id,((Number)order.get("sale_total")).longValue(),
        (Integer)order.get("quote_rate"),null,null)) amount += item.gross();
    c.db.update(
        "insert into"
            + " order_payment(order_id,payment_method,evidence_type,paid_amount,paid_by,paid_at,file_name,media_type,proof)"
            + " values(?,?,?,?,?,?,?,?,?)",
        id,
        method,
        evidence,
        amount,
        actor,
        Common.now(),
        name,
        type,
        bytes);
    c.db.update(
        "update request_order set state_label=?,edit_version=edit_version+1 where id=?", PAID, id);
    c.event("결제완료 · 증빙 등록", actor, id);
    return orders.detail(id, session);
  }

  private static boolean starts(byte[] bytes, int... signature) {
    if (bytes.length < signature.length) return false;
    for (int i = 0; i < signature.length; i++) if ((bytes[i] & 255) != signature[i]) return false;
    return true;
  }

  public Download download(String id, SessionIdentity session) {
    c.require(session, COMPLETE_PAYMENT);
    return c
        .db
        .query(
            "select file_name,media_type,proof from order_payment where order_id=?",
            (rs, n) -> new Download(rs.getString(1), rs.getString(2), rs.getBytes(3)),
            id)
        .stream()
        .findFirst()
        .orElseThrow(() -> new Problem(404, "등록된 결제증빙이 없습니다", ""));
  }
}
