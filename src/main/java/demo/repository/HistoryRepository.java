package demo.repository;

import java.time.Instant;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class HistoryRepository {
  private final JdbcTemplate db;

  public HistoryRepository(JdbcTemplate db) {
    this.db = db;
  }

  public void record(String event, String actor, String reference) {
    db.update(
        "insert into history values(?,?,?,?,?,?)",
        UUID.randomUUID().toString(),
        event,
        actor,
        reference,
        Instant.now().toString(),
        "모의 처리");
  }
}
