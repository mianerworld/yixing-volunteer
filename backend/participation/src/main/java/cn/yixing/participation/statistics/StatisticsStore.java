package cn.yixing.participation.statistics;

import java.time.LocalDateTime;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class StatisticsStore {
    public record ServiceRow(long volunteerId, String displayName, long activityId, String activityTitle,
                             String organizationName, long organizationId, String category,
                             LocalDateTime endTime, int minutes, String content) {}

    private final JdbcTemplate jdbc;

    public StatisticsStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<ServiceRow> rows(Long volunteerId, Long organizationId) {
        return jdbc.query("""
                SELECT r.volunteer_id,u.display_name,a.id,v.title,o.organization_name,a.organization_id,
                       v.category,v.end_time,s.minutes,s.content
                FROM service_record s
                JOIN registration r ON r.id=s.registration_id AND r.status='CONFIRMED'
                JOIN user_account u ON u.id=r.volunteer_id
                JOIN activity a ON a.id=r.activity_id
                JOIN activity_version v ON v.id=a.effective_version_id
                JOIN organization_profile o ON o.user_id=a.organization_id
                WHERE (? IS NULL OR r.volunteer_id=?) AND (? IS NULL OR a.organization_id=?)
                ORDER BY v.end_time DESC,a.id DESC,s.id DESC
                """, (rs, number) -> new ServiceRow(rs.getLong(1), rs.getString(2), rs.getLong(3),
                rs.getString(4), rs.getString(5), rs.getLong(6), rs.getString(7),
                rs.getObject(8, LocalDateTime.class), rs.getInt(9), rs.getString(10)),
                volunteerId, volunteerId, organizationId, organizationId);
    }

    public Long owner(long activityId) {
        return jdbc.query("SELECT organization_id FROM activity WHERE id=?",
                (rs, number) -> rs.getLong(1), activityId).stream().findFirst().orElse(null);
    }
}
