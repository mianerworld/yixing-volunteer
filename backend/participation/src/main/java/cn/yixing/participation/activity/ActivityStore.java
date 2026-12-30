package cn.yixing.participation.activity;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
public class ActivityStore {
    public record Event(long id, long organizationId, int registeredCount, Long effectiveVersionId,
                        Long draftVersionId) {}
    public record Version(long id, long activityId, int versionNo, Long baseVersionId,
                          int draftRevision, Long sourceVersionId, String editState, String title,
                          String category, String location, String descriptionHtml, int capacity,
                          LocalDateTime registrationDeadline, LocalDateTime startTime, LocalDateTime endTime) {}
    public record Application(long id, long activityId, long candidateVersionId, String status,
                              LocalDateTime expiresAt, Long reviewerId, LocalDateTime decidedAt,
                              String reason) {}
    public record Values(String title, String category, String location, String descriptionHtml,
                         int capacity, LocalDateTime registrationDeadline, LocalDateTime startTime,
                         LocalDateTime endTime) {}

    private static final RowMapper<Event> EVENT = (rs, row) -> new Event(rs.getLong("id"),
            rs.getLong("organization_id"), rs.getInt("registered_count"),
            nullableLong(rs, "effective_version_id"), nullableLong(rs, "draft_version_id"));
    private static final RowMapper<Version> VERSION = (rs, row) -> new Version(rs.getLong("id"),
            rs.getLong("activity_id"), rs.getInt("version_no"), nullableLong(rs, "base_version_id"),
            rs.getInt("draft_revision"), nullableLong(rs, "source_version_id"), rs.getString("edit_state"),
            rs.getString("title"), rs.getString("category"), rs.getString("location"),
            rs.getString("description_html"), rs.getInt("capacity"),
            rs.getObject("registration_deadline", LocalDateTime.class),
            rs.getObject("start_time", LocalDateTime.class), rs.getObject("end_time", LocalDateTime.class));
    private static final RowMapper<Application> APPLICATION = (rs, row) -> new Application(
            rs.getLong("id"), rs.getLong("activity_id"), rs.getLong("candidate_version_id"),
            rs.getString("status"), rs.getObject("expires_at", LocalDateTime.class),
            nullableLong(rs, "reviewer_id"), rs.getObject("decided_at", LocalDateTime.class), rs.getString("reason"));

    private final JdbcTemplate jdbc;

    public ActivityStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static Long nullableLong(ResultSet rs, String column) throws SQLException {
        long value = rs.getLong(column);
        return rs.wasNull() ? null : value;
    }

    public LocalDateTime now() {
        return jdbc.queryForObject("SELECT NOW(6)", (rs, row) -> rs.getObject(1, LocalDateTime.class));
    }

    public Event event(long id, boolean lock) {
        String sql = "SELECT id,organization_id,registered_count,effective_version_id,draft_version_id "
                + "FROM activity WHERE id=?" + (lock ? " FOR UPDATE" : "");
        return jdbc.query(sql, EVENT, id).stream().findFirst().orElse(null);
    }

    public Version version(long id) {
        return jdbc.query("SELECT * FROM activity_version WHERE id=?", VERSION, id)
                .stream().findFirst().orElse(null);
    }

    public Application pending(long activityId) {
        return jdbc.query("SELECT * FROM activity_review_application "
                + "WHERE activity_id=? AND status='PENDING' FOR UPDATE", APPLICATION, activityId)
                .stream().findFirst().orElse(null);
    }

    public Application currentApplication(long activityId) {
        return jdbc.query("SELECT * FROM activity_review_application "
                + "WHERE activity_id=? AND status='PENDING'", APPLICATION, activityId)
                .stream().findFirst().orElse(null);
    }

    public Application application(long id, boolean lock) {
        return jdbc.query("SELECT * FROM activity_review_application WHERE id=?" + (lock ? " FOR UPDATE" : ""),
                APPLICATION, id).stream().findFirst().orElse(null);
    }

    public Long applicationActivity(long id) {
        return jdbc.query("SELECT activity_id FROM activity_review_application WHERE id=?",
                (rs, row) -> rs.getLong(1), id).stream().findFirst().orElse(null);
    }

    public Long versionOwner(long id) {
        return jdbc.query("SELECT a.organization_id FROM activity_version v "
                + "JOIN activity a ON a.id=v.activity_id WHERE v.id=?", (rs, row) -> rs.getLong(1), id)
                .stream().findFirst().orElse(null);
    }

    public boolean rejectedOrExpired(long versionId) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM activity_review_application "
                + "WHERE candidate_version_id=? AND status IN ('REJECTED','EXPIRED')", Integer.class, versionId);
        return count != null && count > 0;
    }

    public int nextVersionNo(long activityId) {
        return jdbc.queryForObject("SELECT COALESCE(MAX(version_no),0)+1 FROM activity_version WHERE activity_id=?",
                Integer.class, activityId);
    }

    public long insertActivity(long owner) {
        jdbc.update("INSERT INTO activity(organization_id) VALUES(?)", owner);
        return insertedId();
    }

    public long insertVersion(long activityId, int number, Long base, Long source, Values input) {
        jdbc.update("""
                INSERT INTO activity_version(activity_id,version_no,base_version_id,source_version_id,
                  edit_state,title,category,location,description_html,capacity,registration_deadline,start_time,end_time)
                VALUES(?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?)
                """, activityId, number, base, source, input.title(), input.category(), input.location(),
                input.descriptionHtml(), input.capacity(), input.registrationDeadline(), input.startTime(),
                input.endTime());
        return insertedId();
    }

    public long copyVersion(long activityId, int number, Long base, long source) {
        jdbc.update("""
                INSERT INTO activity_version(activity_id,version_no,base_version_id,source_version_id,
                  edit_state,title,category,location,description_html,capacity,registration_deadline,start_time,end_time)
                SELECT activity_id,?,?,id,'DRAFT',title,category,location,description_html,capacity,
                  registration_deadline,start_time,end_time
                FROM activity_version WHERE id=? AND activity_id=? AND edit_state='FROZEN'
                """, number, base, source, activityId);
        return insertedId();
    }

    public void copyImages(long activityId, long source, long target, long owner) {
        jdbc.update("""
                INSERT INTO activity_image(activity_id,version_id,file_id)
                SELECT i.activity_id,?,i.file_id FROM activity_image i
                JOIN file_asset f ON f.id=i.file_id AND f.owner_user_id=? AND f.purpose='DESCRIPTION'
                WHERE i.activity_id=? AND i.version_id=?
                """, target, owner, activityId, source);
    }

    public int pointDraft(long activityId, long draftId) {
        return jdbc.update("UPDATE activity SET draft_version_id=? WHERE id=? AND draft_version_id IS NULL",
                draftId, activityId);
    }

    public int patch(long activityId, long draftId, int revision, Long base, Values input) {
        return jdbc.update("""
                UPDATE activity_version SET title=?,category=?,location=?,description_html=?,capacity=?,
                  registration_deadline=?,start_time=?,end_time=?,draft_revision=draft_revision+1
                WHERE id=? AND activity_id=? AND edit_state='DRAFT' AND draft_revision=?
                  AND base_version_id <=> ?
                """, input.title(), input.category(), input.location(), input.descriptionHtml(), input.capacity(),
                input.registrationDeadline(), input.startTime(), input.endTime(), draftId, activityId, revision, base);
    }

    public int clearDraft(long activityId, long draftId) {
        return jdbc.update("UPDATE activity SET draft_version_id=NULL WHERE id=? AND draft_version_id=?",
                activityId, draftId);
    }

    public int freeze(long draftId, int revision) {
        return jdbc.update("UPDATE activity_version SET edit_state='FROZEN' "
                + "WHERE id=? AND edit_state='DRAFT' AND draft_revision=?", draftId, revision);
    }

    public long insertApplication(long activityId, long candidate, LocalDateTime expires) {
        jdbc.update("INSERT INTO activity_review_application(activity_id,candidate_version_id,expires_at) "
                + "VALUES(?,?,?)", activityId, candidate, expires);
        return insertedId();
    }

    public int expire(long applicationId) {
        return jdbc.update("UPDATE activity_review_application SET status='EXPIRED',decided_at=NOW(6) "
                + "WHERE id=? AND status='PENDING'", applicationId);
    }

    public int decide(long applicationId, String decision, long reviewer, String reason) {
        return jdbc.update("UPDATE activity_review_application SET status=?,reviewer_id=?,decided_at=NOW(6), "
                + "reason=? WHERE id=? AND status='PENDING'", decision, reviewer, reason, applicationId);
    }

    public int publish(long activityId, long versionId) {
        return jdbc.update("UPDATE activity SET effective_version_id=? WHERE id=?", versionId, activityId);
    }

    public List<Long> pendingIds() {
        return jdbc.query("SELECT activity_id FROM activity_review_application WHERE status='PENDING'",
                (rs, row) -> rs.getLong(1));
    }

    public List<Application> applications(String status, int limit, long offset) {
        return jdbc.query("SELECT * FROM activity_review_application WHERE (? IS NULL OR status=?) "
                + "ORDER BY id DESC LIMIT ? OFFSET ?", APPLICATION, status, status, limit, offset);
    }

    public long applicationCount(String status) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM activity_review_application "
                + "WHERE (? IS NULL OR status=?)", Long.class, status, status);
    }

    public List<Long> ownedActivityIds(long owner, int limit, long offset) {
        return jdbc.query("SELECT id FROM activity WHERE organization_id=? ORDER BY id DESC LIMIT ? OFFSET ?",
                (rs, row) -> rs.getLong(1), owner, limit, offset);
    }

    public long ownedActivityCount(long owner) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM activity WHERE organization_id=?", Long.class, owner);
    }

    public List<Application> activityApplications(long activityId, int limit, long offset) {
        return jdbc.query("SELECT * FROM activity_review_application WHERE activity_id=? "
                + "ORDER BY id DESC LIMIT ? OFFSET ?", APPLICATION, activityId, limit, offset);
    }

    public long activityApplicationCount(long activityId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM activity_review_application WHERE activity_id=?",
                Long.class, activityId);
    }

    private long insertedId() {
        return jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
    }
    public record SummarySnapshot(String html, LocalDateTime updatedAt) {}

    public SummarySnapshot summarySnapshot(long id) {
        return jdbc.queryForObject("SELECT summary_html,summary_updated_at FROM activity WHERE id=?",
                (rs, row) -> new SummarySnapshot(rs.getString(1), rs.getObject(2, LocalDateTime.class)), id);
    }

    public LocalDateTime summaryUpdatedAt(long id) {
        return jdbc.queryForObject("SELECT summary_updated_at FROM activity WHERE id=?",
                (rs, row) -> rs.getObject(1, LocalDateTime.class), id);
    }

    public void saveSummary(long id, String html) {
        jdbc.update("UPDATE activity SET summary_html=?,summary_updated_at=NOW(6) WHERE id=?", html, id);
    }
}
