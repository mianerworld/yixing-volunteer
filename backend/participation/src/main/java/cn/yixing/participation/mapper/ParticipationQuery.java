package cn.yixing.participation.mapper;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface ParticipationQuery {
    record Filter(Long volunteer, Long activity, Long owner, String status, String keyword,
                  long offset, int size, Long registration, LocalDateTime asOf) {}

    // NOW(6) is fixed per statement, not per transaction.
    @Select("SELECT NOW(6)")
    LocalDateTime serverTime();

    @Select("SELECT organization_id FROM activity WHERE id=#{id}")
    Long owner(long id);

    List<Map<String, Object>> rows(Filter filter);
    long count(Filter filter);

    @Select("""
        SELECT a.id,v.title,v.location,v.category,v.capacity,a.registered_count AS registeredCount,
          v.capacity-a.registered_count AS remainingCapacity, o.organization_name AS organizationDisplayName,
          CONCAT(DATE_FORMAT(v.start_time,'%Y-%m-%dT%H:%i:%s'),'+08:00') AS startTime,
          CONCAT(DATE_FORMAT(v.end_time,'%Y-%m-%dT%H:%i:%s'),'+08:00') AS endTime,
          CONCAT(DATE_FORMAT(v.registration_deadline,'%Y-%m-%dT%H:%i:%s'),'+08:00') AS registrationDeadline,
          CASE WHEN NOW(6)>=v.end_time THEN 'ENDED' WHEN NOW(6)>=v.start_time THEN 'ONGOING'
            WHEN NOW(6)>=v.registration_deadline THEN 'CLOSED'
            WHEN a.registered_count>=v.capacity THEN 'FULL' ELSE 'OPEN' END AS availability,
          r.status AS myRegistrationStatus
        FROM activity a JOIN activity_version v ON v.id=a.effective_version_id
        JOIN organization_profile o ON o.user_id=a.organization_id
        LEFT JOIN registration r ON r.activity_id=a.id AND r.volunteer_id=#{user}
        WHERE (#{owner} IS NULL OR a.organization_id=#{owner}) AND a.id>#{after}
        ORDER BY a.id LIMIT 100
        """)
    List<Map<String, Object>> choices(long user, Long owner, long after);
}
