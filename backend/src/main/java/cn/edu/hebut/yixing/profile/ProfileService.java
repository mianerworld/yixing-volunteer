package cn.edu.hebut.yixing.profile;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.security.CurrentUser;
import cn.edu.hebut.yixing.verification.VerificationStore;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProfileService {
    private final ProfileStore profiles;
    private final VerificationStore accounts;

    public ProfileService(ProfileStore profiles, VerificationStore accounts) {
        this.profiles = profiles;
        this.accounts = accounts;
    }

    private long subject(CurrentUser actor, boolean lock) {
        var state = accounts.require(actor, lock);
        if (!Set.of("VOLUNTEER", "ORGANIZATION").contains(state.role())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
        return state.id();
    }

    @Transactional(isolation = Isolation.REPEATABLE_READ, readOnly = true)
    public ProfileStore.View mine(CurrentUser actor) {
        return profiles.view(subject(actor, false));
    }

    @Transactional
    public ProfileStore.View update(CurrentUser actor, Map<String, JsonNode> input) {
        long id = subject(actor, true);
        if (input == null || input.isEmpty() || !Set.of("displayName", "contact").containsAll(input.keySet())) {
            throw new BusinessException(ApiError.PROFILE_FIELDS_INVALID);
        }
        // Validate the complete patch before writing either field; omitted fields stay unchanged
        String name = input.containsKey("displayName")
                ? text(input.get("displayName"), 50, false, ApiError.INVALID_DISPLAY_NAME) : null;
        String contact = input.containsKey("contact")
                ? text(input.get("contact"), 100, true, ApiError.INVALID_CONTACT) : null;
        profiles.update(id, input.containsKey("displayName"), name, input.containsKey("contact"), contact);
        return profiles.view(id);
    }

    private String text(JsonNode node, int limit, boolean emptyAllowed, ApiError error) {
        if (node == null || !node.isTextual() || node.textValue().codePoints().anyMatch(Character::isISOControl)) {
            throw new BusinessException(error);
        }
        String value = node.textValue().strip();
        if (value.length() > limit || (!emptyAllowed && value.isBlank())) {
            throw new BusinessException(error);
        }
        return value.isEmpty() ? null : value;
    }
}
