package cn.yixing.participation.activity;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class ActivityBrowseStore {
    public record Filter(String keyword, String category, LocalDateTime start, LocalDateTime end) {}
    public record Row(long id, long effectiveVersionId, String title, String category, String location,
                      String organizationDisplayName, int capacity, int registeredCount,
                      LocalDateTime startTime, LocalDateTime endTime, LocalDateTime registrationDeadline,
                      LocalDateTime serverTime, String descriptionHtml, String summaryHtml,
                      String myRegistrationStatus, LocalDateTime summaryUpdatedAt) {}
    private final JdbcTemplate jdbc;

    public ActivityBrowseStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static final String FROM = " FROM activity a JOIN activity_version v ON v.id=a.effective_version_id "
            + "JOIN organization_profile o ON o.user_id=a.organization_id ";

    private String where(Filter filter, List<Object> args) {
        String sql = " WHERE 1=1";
        if (filter.keyword() != null) {
            sql += " AND (LOCATE(?,v.title)>0 OR LOCATE(?,v.location)>0 OR LOCATE(?,o.organization_name)>0)";
            args.add(filter.keyword());
            args.add(filter.keyword());
            args.add(filter.keyword());
        }
        if (filter.category() != null) {
            sql += " AND v.category=?";
            args.add(filter.category());
        }
        if (filter.start() != null) {
            sql += " AND v.start_time>=?";
            args.add(filter.start());
        }
        if (filter.end() != null) {
            sql += " AND v.start_time<?";
            args.add(filter.end());
        }
        return sql;
    }

    public long count(Filter filter) {
        List<Object> args = new ArrayList<>();
        String scope = where(filter, args);
        return jdbc.queryForObject("SELECT COUNT(*)" + FROM + scope, Long.class, args.toArray());
    }

    public List<Row> rows(Filter filter, Long activityId, Long volunteerId, int limit, long offset) {
        List<Object> args = new ArrayList<>();
        args.add(volunteerId);
        String scope = where(filter, args);
        if (activityId != null) {
            scope += " AND a.id=?";
            args.add(activityId);
        }
        args.add(limit);
        args.add(offset);
        String queryFrom = FROM + scope + " ORDER BY v.start_time DESC,a.id DESC LIMIT ? OFFSET ?";
        if (activityId == null) {
            // Page narrow keys before loading HTML and the per-volunteer registration status.
            queryFrom = " FROM (SELECT a.id,a.effective_version_id,v.start_time" + FROM + scope
                    + " ORDER BY v.start_time DESC,a.id DESC LIMIT ? OFFSET ?) page"
                    + " JOIN activity a ON a.id=page.id"
                    + " JOIN activity_version v ON v.id=page.effective_version_id"
                    + " JOIN organization_profile o ON o.user_id=a.organization_id"
                    + " ORDER BY page.start_time DESC,page.id DESC";
        }
        return jdbc.query("""
                SELECT a.id,a.effective_version_id,v.title,v.category,v.location,o.organization_name,
                  v.capacity,a.registered_count,v.start_time,v.end_time,v.registration_deadline,NOW(6) AS server_time,
                  v.description_html,a.summary_html,a.summary_updated_at,
                  (SELECT r.status FROM registration r WHERE r.activity_id=a.id AND r.volunteer_id=?) AS mine
                """ + queryFrom, (rs, number) ->
                new Row(rs.getLong("id"), rs.getLong("effective_version_id"), rs.getString("title"),
                        rs.getString("category"), rs.getString("location"), rs.getString("organization_name"),
                        rs.getInt("capacity"), rs.getInt("registered_count"),
                        rs.getObject("start_time", LocalDateTime.class), rs.getObject("end_time", LocalDateTime.class),
                        rs.getObject("registration_deadline", LocalDateTime.class),
                        rs.getObject("server_time", LocalDateTime.class), rs.getString("description_html"),
                        rs.getString("summary_html"), rs.getString("mine"),
                        rs.getObject("summary_updated_at", LocalDateTime.class)), args.toArray());
    }
}
