package demo.service;

import demo.model.Problem;

import static demo.service.StaffAccess.Action.*;

import static demo.service.Common.*;

import demo.model.SessionIdentity;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;

@Service
public class CatalogHistory {
  final Common c;

  CatalogHistory(Common c) {
    this.c = c;
  }

  public record Rollback(long revision, String batch) {}

  @Transactional
  public Object rollback(Rollback req, SessionIdentity s) {
    String actor = c.require(s, PUBLISH);
    var active = c.active(true);
    if (((Number) active.get("revision")).longValue() != req.revision)
      throw new Problem(409, "비교 기준 변경", "");
    if (req.batch == null
        || c.db.queryForObject(
                "select count(*) from history where ref=? and event='게시'", Integer.class, req.batch)
            == 0) throw new Problem(422, "게시 이력이 없는 배치", "");
    if (!req.batch.equals(active.get("batch_id"))) {
      c.db.update(
          "update active_catalog set revision=revision+1,batch_id=?,publisher=?,published=? where"
              + " id=1",
          req.batch,
          actor,
          now());
      c.recordRevision();
      c.event("롤백", actor, req.batch);
    }
    return c.active(false);
  }
}
