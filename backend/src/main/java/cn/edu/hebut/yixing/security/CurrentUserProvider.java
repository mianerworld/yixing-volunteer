package cn.edu.hebut.yixing.security;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

@Component
public class CurrentUserProvider {
    public CurrentUser requireCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken
                || !(authentication.getPrincipal() instanceof CurrentUser)) {
            throw new BusinessException(ApiError.UNAUTHORIZED);
        }
        return (CurrentUser) authentication.getPrincipal();
    }

    public CurrentUser requireRole(UserRole requiredRole) {
        CurrentUser user = requireCurrentUser();
        if (user.role() != requiredRole) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
        return user;
    }
}
