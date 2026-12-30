package cn.edu.hebut.yixing.auth;

import cn.edu.hebut.yixing.security.UserRole;

public record Account(Long id, String username, String passwordHash, String displayName,
        UserRole role, String status, long tokenVersion, String verificationStatus) {
    public UserView view() {
        return new UserView(id, username, role, status, verificationStatus, displayName);
    }

    public record UserView(long id, String username, UserRole role, String status,
            String verificationStatus, String displayName) { }
}
