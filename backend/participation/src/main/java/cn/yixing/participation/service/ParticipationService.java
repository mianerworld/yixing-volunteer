package cn.yixing.participation.service;

import cn.yixing.participation.mapper.ParticipationMapper;
import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.mapper.ParticipationMapper.Booking;
import cn.yixing.participation.mapper.ParticipationMapper.Event;
import cn.yixing.participation.mapper.ParticipationMapper.Version;
import java.time.Duration;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ParticipationService {
    public record Identity(long id, long tokenVersion) {}
    public record Registration(long id, long activityId, String status) {}
    public record Confirmation(String attendance, Integer minutes, String content) {}
    public record Result(long registrationId, String status, Long serviceRecordId) {}

    private final ParticipationMapper db;

    public ParticipationService(ParticipationMapper db) {
        this.db = db;
    }

    public Account require(Identity identity, String role, boolean verified) {
        Account user = db.account(identity.id());
        if (user == null) {
            throw Problem.unauthorized();
        }
        if (!"ACTIVE".equals(user.status())) {
            throw Problem.forbidden();
        }
        if (identity.tokenVersion() != user.tokenVersion()) {
            throw Problem.unauthorized();
        }
        if ((role != null && !role.equals(user.role()))
                || (verified && !"APPROVED".equals(user.verificationStatus()))) {
            throw Problem.forbidden();
        }
        return user;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Registration register(Identity identity, long activityId) {
        require(identity, "VOLUNTEER", true);
        Event event = db.lockActivity(activityId);
        if (event == null || event.effectiveVersionId() == null) {
            throw Problem.missing();
        }
        Version version = db.version(event.effectiveVersionId());
        if (!version.serverTime().isBefore(version.registrationDeadline())) {
            throw new Problem(409, "CLOSED", "报名已截止");
        }
        if (db.reserve(activityId, version.capacity()) != 1) {
            throw new Problem(409, "FULL", "活动已满员");
        }
        try {
            db.register(activityId, identity.id());
        } catch (DuplicateKeyException duplicate) {
            // Escape the transaction so that even a duplicate rolls back the reserved seat.
            throw new Problem(409, "ALREADY_REGISTERED", "你已报名该活动");
        }
        return new Registration(db.insertedId(), activityId, "REGISTERED");
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Result confirm(Identity identity, long id, Confirmation input) {
        require(identity, "ORGANIZATION", true);
        Long activityId = db.activityOf(id);
        if (activityId == null) {
            throw Problem.missing();
        }
        Event event = db.lockActivity(activityId);
        if (event == null || event.organizationId() != identity.id()) {
            throw Problem.forbidden();
        }
        Booking booking = db.lockRegistration(id);
        if (booking == null || booking.activityId() != activityId || event.effectiveVersionId() == null) {
            throw Problem.missing();
        }
        Version version = db.version(event.effectiveVersionId());
        if (version.serverTime().isBefore(version.endTime())) {
            throw new Problem(409, "NOT_ENDED", "活动尚未结束");
        }
        if (!"REGISTERED".equals(booking.status())) {
            throw alreadyHandled();
        }
        boolean present = "PRESENT".equals(input.attendance());
        long limit = Duration.between(version.startTime(), version.endTime()).toMinutes();
        if (present) {
            if (input.minutes() == null || input.minutes() < 1 || input.minutes() > limit
                    || input.content() == null || input.content().isBlank() || input.content().length() > 2000) {
                throw Problem.invalid();
            }
        } else if (!"ABSENT".equals(input.attendance()) || input.minutes() != null || input.content() != null) {
            throw Problem.invalid();
        }
        String status = present ? "CONFIRMED" : "ABSENT";
        if (db.finish(id, status, identity.id()) != 1) {
            throw alreadyHandled();
        }
        if (!present) {
            return new Result(id, status, null);
        }
        db.recordService(id, input.minutes(), input.content().strip(), identity.id());
        return new Result(id, status, db.insertedId());
    }

    private Problem alreadyHandled() {
        return new Problem(409, "ALREADY_HANDLED", "该报名已处理，请刷新名单");
    }
}
