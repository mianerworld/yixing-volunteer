package cn.edu.hebut.yixing.security;

import java.security.Principal;
import java.util.Objects;

public record CurrentUser(long userId, UserRole role, long tokenVersion) implements Principal {
    public CurrentUser {
        Objects.requireNonNull(role, "role is required");
        if (userId < 1 || tokenVersion < 0) {
            throw new IllegalArgumentException("Invalid authenticated user identity");
        }
    }

    @Override
    public String getName() {
        return Long.toString(userId);
    }
}
