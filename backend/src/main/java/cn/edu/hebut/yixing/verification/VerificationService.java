package cn.edu.hebut.yixing.verification;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.security.CurrentUser;
import java.util.List;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.util.Set;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class VerificationService {
    public record Input(@NotNull @PositiveOrZero Long revision, String realName, String studentNumber,
            String organizationName, String leaderName, Long proofId) { }
    public record Decision(@NotNull @PositiveOrZero Long revision, String decision, String reason) { }
    public record Item(long userId, String username, String role, String status,
            String verificationStatus, long revision) { }
    public record Page(List<Item> items, int page, int pageSize, long total) { }
    private final VerificationStore db;

    public VerificationService(VerificationStore db) {
        this.db = db;
    }

    private void subject(VerificationStore.State state) {
        if (state == null) {
            throw new BusinessException(ApiError.NOT_FOUND);
        }
        if (!Set.of("VOLUNTEER", "ORGANIZATION").contains(state.role())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
    }

    private void admin(CurrentUser user, boolean lock) {
        if (!"ADMIN".equals(db.require(user, lock).role())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
    }

    private String field(String text, int limit) {
        if (text == null || text.isBlank() || text.strip().length() > limit
                || text.codePoints().anyMatch(Character::isISOControl)) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        return text.strip();
    }

    @Transactional(isolation = Isolation.REPEATABLE_READ, readOnly = true)
    public VerificationStore.Details mine(CurrentUser user) {
        var state = db.require(user, false);
        subject(state);
        return db.details(state);
    }

    @Transactional
    public VerificationStore.Details submit(CurrentUser user, Input input) {
        var state = db.require(user, true);
        subject(state);
        if (input == null || input.revision() == null || input.revision() != state.revision()
                || "PENDING".equals(state.verificationStatus())) {
            throw new BusinessException(ApiError.CONFLICT);
        }
        try {
            if ("VOLUNTEER".equals(state.role())) {
                if (input.organizationName() != null || input.leaderName() != null || input.proofId() != null) {
                    throw new BusinessException(ApiError.BAD_REQUEST);
                }
                db.volunteer(state.id(), field(input.realName(), 100), field(input.studentNumber(), 100));
            } else {
                if (input.realName() != null || input.studentNumber() != null || input.proofId() == null
                        || input.proofId() < 1) {
                    throw new BusinessException(ApiError.BAD_REQUEST);
                }
                var proof = db.asset(input.proofId());
                if (proof == null || !"PROOF".equals(proof.purpose()) || proof.owner() != state.id()) {
                    throw new BusinessException(ApiError.FORBIDDEN);
                }
                db.organization(state.id(), field(input.organizationName(), 200),
                        field(input.leaderName(), 100), input.proofId());
            }
            db.pending(state.id());
        } catch (DuplicateKeyException exception) {
            throw new BusinessException(ApiError.STUDENT_NUMBER_TAKEN);
        }
        return db.details(db.state(state.id(), false));
    }

    @Transactional(isolation = Isolation.REPEATABLE_READ, readOnly = true)
    public VerificationStore.Details review(CurrentUser user, long id) {
        admin(user, false);
        var state = db.state(id, false);
        subject(state);
        return db.details(state);
    }

    @Transactional(readOnly = true)
    public Page page(CurrentUser user, String status, String role, int page, int size) {
        admin(user, false);
        if (!Set.of("UNSUBMITTED", "PENDING", "APPROVED", "REJECTED").contains(status)
                || (role != null && !Set.of("VOLUNTEER", "ORGANIZATION").contains(role))
                || page < 1 || size < 1 || size > 100) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        var items = db.page(status, role, (page - 1L) * size, size).stream()
                .map(row -> new Item(row.id(), row.username(), row.role(), row.status(),
                        row.verificationStatus(), row.revision())).toList();
        return new Page(items, page, size, db.count(status, role));
    }

    @Transactional
    public VerificationStore.Details decide(CurrentUser user, long id, Decision input) {
        admin(user, true);
        var state = db.state(id, true);
        subject(state);
        if (!"ACTIVE".equals(state.status())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
        if (input == null || input.revision() == null || input.revision() != state.revision()
                || !"PENDING".equals(state.verificationStatus())) {
            throw new BusinessException(ApiError.CONFLICT);
        }
        if (!Set.of("APPROVED", "REJECTED").contains(String.valueOf(input.decision()))) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        String reason = "REJECTED".equals(input.decision()) ? field(input.reason(), 500) : null;
        db.decide(id, input.decision(), reason);
        return db.details(db.state(id, false));
    }
}
