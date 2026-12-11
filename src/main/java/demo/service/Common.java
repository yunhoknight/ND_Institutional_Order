package demo.service;

import demo.repository.HistoryRepository;

import com.fasterxml.jackson.databind.*;
import demo.model.SessionIdentity;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
class Common {
  final JdbcTemplate db;
  final ObjectMapper mapper;

  final StaffAccess access;

  private final HistoryRepository history;

  Common(JdbcTemplate db, ObjectMapper mapper, StaffAccess access, HistoryRepository history) {
    this.history = history;
    this.access = access;
    this.db = db;
    this.mapper = mapper;
  }

  static String id() {
    return UUID.randomUUID().toString();
  }

  void recordRevision() {
    db.update(
        "insert into catalog_revision(revision,batch_id) select revision,batch_id from"
            + " active_catalog where id=1");
  }

  static String now() {
    return Instant.now().toString();
  }

  static String hash(byte[] data) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  String json(Object o) {
    try {
      return mapper.writeValueAsString(o);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  JsonNode read(String s) {
    try {
      return mapper.readTree(s);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  Map<String, Object> active(boolean lock) {
    return db.queryForMap("select * from active_catalog where id=1" + (lock ? " for update" : ""));
  }

  void event(String name, String actor, String ref) {
    history.record(name, actor, ref);
  }

  String require(SessionIdentity session, StaffAccess.Action action) {
    return access.require(session, action);
  }
}
