package cn.edu.hebut.yixing.security;

import java.util.List;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CurrentUserProviderTest {
    private final CurrentUserProvider provider = new CurrentUserProvider();

    @AfterEach
    void clearIdentity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void rejectsMissingAnonymousAndUntrustedPrincipals() {
        assertUnauthorized();
        SecurityContextHolder.getContext().setAuthentication(new AnonymousAuthenticationToken(
                "test-key", "anonymous", List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS"))));
        assertUnauthorized();
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("11", null, List.of()));
        assertUnauthorized();
    }

    @Test
    void rejectsUnauthenticatedIdentity() {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.unauthenticated(
                new CurrentUser(11, UserRole.VOLUNTEER, 2), null));
        assertUnauthorized();
    }

    @Test
    void readsTrustedPrincipalAndChecksRole() {
        CurrentUser user = new CurrentUser(11, UserRole.VOLUNTEER, 2);
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(user, null, List.of()));
        assertThat(provider.requireCurrentUser()).isEqualTo(user);
        assertThat(user.getName()).isEqualTo("11");
        assertThat(provider.requireRole(UserRole.VOLUNTEER)).isEqualTo(user);
        assertThatThrownBy(() -> provider.requireRole(UserRole.ADMIN))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.error()).isEqualTo(ApiError.FORBIDDEN));
    }

    @Test
    void rejectsInvalidPrincipalFields() {
        assertThatThrownBy(() -> new CurrentUser(0, UserRole.ADMIN, 0))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new CurrentUser(1, UserRole.ADMIN, -1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new CurrentUser(1, null, 0)).isInstanceOf(NullPointerException.class);
    }

    private void assertUnauthorized() {
        assertThatThrownBy(provider::requireCurrentUser).isInstanceOfSatisfying(BusinessException.class,
                error -> assertThat(error.error()).isEqualTo(ApiError.UNAUTHORIZED));
    }
}
