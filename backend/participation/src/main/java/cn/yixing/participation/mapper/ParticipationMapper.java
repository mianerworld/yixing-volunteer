package cn.yixing.participation.mapper;

import java.time.LocalDateTime;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface ParticipationMapper {
    record Account(long id, String username, String displayName, String role, String status,
                   String verificationStatus, long tokenVersion) {}
    record Event(long id, long organizationId, int registeredCount, Long effectiveVersionId) {}
    record Version(int capacity, LocalDateTime registrationDeadline, LocalDateTime startTime,
                   LocalDateTime endTime, LocalDateTime serverTime) {}
    record Booking(long id, long activityId, String status) {}

    @Select("""
        SELECT id,username,display_name,role,status,verification_status,token_version
        FROM user_account WHERE id=#{id} FOR SHARE
        """)
    Account account(long id);

    @Select("""
        SELECT id,organization_id,registered_count,effective_version_id
        FROM activity WHERE id=#{id} FOR UPDATE
        """)
    Event lockActivity(long id);

    // NOW is evaluated at statement start, so this must follow the locking statement.
    @Select("""
        SELECT capacity,registration_deadline,start_time,end_time,NOW(6)
        FROM activity_version WHERE id=#{id}
        """)
    Version version(long id);

    @Update("""
        UPDATE activity SET registered_count=registered_count+1
        WHERE id=#{id} AND registered_count < #{capacity}
        """)
    int reserve(long id, int capacity);

    @Insert("INSERT INTO registration(activity_id,volunteer_id) VALUES(#{activity},#{volunteer})")
    int register(long activity, long volunteer);

    @Select("SELECT LAST_INSERT_ID()")
    long insertedId();

    @Select("SELECT activity_id FROM registration WHERE id=#{id}")
    Long activityOf(long id);

    @Select("SELECT id,activity_id,status FROM registration WHERE id=#{id} FOR UPDATE")
    Booking lockRegistration(long id);

    @Update("""
        UPDATE registration SET status=#{status},handled_by=#{owner},handled_at=NOW(6)
        WHERE id=#{id} AND status='REGISTERED'
        """)
    int finish(long id, String status, long owner);

    @Insert("""
        INSERT INTO service_record(registration_id,minutes,content,confirmed_by)
        VALUES(#{id},#{minutes},#{content},#{owner})
        """)
    int recordService(long id, int minutes, String content, long owner);
}
