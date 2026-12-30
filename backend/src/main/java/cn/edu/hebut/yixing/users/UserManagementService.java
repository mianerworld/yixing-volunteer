package cn.edu.hebut.yixing.users;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.security.CurrentUser;
import cn.edu.hebut.yixing.verification.VerificationStore;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserManagementService {
    public record Edit(@JsonDeserialize(using = StrictTextDeserializer.class) String displayName,
            String status, String expectedStatus) { }
    public record RoleChange(@NotBlank String role, @NotBlank String expectedRole) { }
    public record Page(List<UserManagementStore.Item> items, int page, int pageSize, long total) { }
    private static final Set<String> ROLES = Set.of("VOLUNTEER", "ORGANIZATION");
    private static final Set<String> STATUSES = Set.of("ACTIVE", "DISABLED");
    private final UserManagementStore db;
    private final VerificationStore accounts;
    private final ObjectMapper json;

    public UserManagementService(UserManagementStore db, VerificationStore accounts, ObjectMapper json) {
        this.db = db;
        this.accounts = accounts;
        this.json = json;
    }

    private void admin(CurrentUser actor, boolean lock) {
        if (!"ADMIN".equals(accounts.require(actor, lock).role())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
    }

    private VerificationStore.State target(long id, boolean lock) {
        var state = accounts.state(id, lock);
        if (state == null) {
            throw new BusinessException(ApiError.NOT_FOUND);
        }
        if (!ROLES.contains(state.role())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
        return state;
    }

    private String field(String value, int limit) {
        if (value.isBlank() || value.strip().length() > limit
                || value.codePoints().anyMatch(Character::isISOControl)) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        return value.strip();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Page page(CurrentUser actor, String role, String status, String keyword, int page, int size) {
        admin(actor, false);
        if ((role != null && !ROLES.contains(role)) || (status != null && !STATUSES.contains(status))
                || page < 1 || size < 1 || size > 100) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        String term = keyword == null || keyword.isBlank() ? null : field(keyword, 100);
        return new Page(db.page(role, status, term, (page - 1L) * size, size), page, size,
                db.count(role, status, term));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public UserManagementStore.Item edit(CurrentUser actor, long id, Edit input) {
        admin(actor, true);
        target(id, false);
        var state = target(id, true);
        if (input == null || (input.displayName() == null && input.status() == null)
                || (input.status() == null && input.expectedStatus() != null)
                || (input.status() != null && (!STATUSES.contains(input.status())
                || !STATUSES.contains(String.valueOf(input.expectedStatus()))))) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        if (input.status() != null && !state.status().equals(input.expectedStatus())) {
            throw new BusinessException(ApiError.CONFLICT);
        }
        String name = input.displayName() == null ? db.item(id).displayName() : field(input.displayName(), 50);
        String status = input.status() == null ? state.status() : input.status();
        boolean revoke = "ACTIVE".equals(state.status()) && "DISABLED".equals(status);
        db.edit(id, name, status, revoke);
        return db.item(id);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public UserManagementStore.Item role(CurrentUser actor, long id, RoleChange input) {
        admin(actor, true);
        target(id, false);
        var state = target(id, true);
        if (input == null || !ROLES.contains(String.valueOf(input.role()))
                || !ROLES.contains(String.valueOf(input.expectedRole()))) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        if (!state.role().equals(input.expectedRole())) {
            throw new BusinessException(ApiError.CONFLICT);
        }
        if (state.role().equals(input.role())) {
            return db.item(id);
        }
        if (db.linked(id)) {
            throw new BusinessException(ApiError.ROLE_HAS_BUSINESS);
        }
        try {
            db.archive(id, actor.userId(), state.role(), input.role(), state.verificationStatus(),
                    state.rejectionReason(), json.writeValueAsString(accounts.details(state)));
            db.role(id, input.role());
        } catch (DataIntegrityViolationException exception) {
            throw new BusinessException(ApiError.CONFLICT);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Cannot archive role profile", exception);
        }
        return db.item(id);
    }
}
