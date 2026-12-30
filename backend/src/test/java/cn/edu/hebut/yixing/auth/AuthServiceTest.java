package cn.edu.hebut.yixing.auth;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.security.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class AuthServiceTest {
    private final AccountMapper accounts = mock(AccountMapper.class);
    private final PasswordEncoder passwords = mock(PasswordEncoder.class);
    private final JwtService tokens = mock(JwtService.class);
    private AuthService service;

    @BeforeEach
    void setup() {
        when(passwords.encode("dummy-password-never-an-account")).thenReturn("dummy-hash");
        service = new AuthService(accounts, passwords, tokens);
    }

    @Test
    void duplicateRegistrationStopsBeforeReadingOrIssuingAnAccount() {
        when(passwords.encode("fixture-password")).thenReturn("encoded");
        doThrow(new DuplicateKeyException("private SQL details"))
                .when(accounts).insert("fixture", "encoded", "VOLUNTEER");
        assertThatThrownBy(() -> service.register("fixture", "fixture-password", "VOLUNTEER"))
                .isInstanceOf(BusinessException.class).hasMessage(ApiError.USERNAME_TAKEN.message());
        verify(accounts, never()).byUsername("fixture");
        verifyNoInteractions(tokens);
    }

    @Test
    void unknownAccountUsesDummyHashAndNeverIssuesTokenEvenIfEncoderMatches() {
        when(passwords.matches("fixture-password", "dummy-hash")).thenReturn(true);
        assertThatThrownBy(() -> service.login("missing", "fixture-password"))
                .isInstanceOf(BusinessException.class).hasMessage(ApiError.LOGIN_FAILED.message());
        verify(passwords).matches("fixture-password", "dummy-hash");
        verifyNoInteractions(tokens);
    }

    @Test
    void invalidSeedHashFallsBackToDummyAndNeverIssuesToken() {
        when(accounts.byUsername("seed")).thenReturn(new Account(1L, "seed", "!", "虚构",
                UserRole.VOLUNTEER, "ACTIVE", 0, "UNSUBMITTED"));
        when(passwords.matches("fixture-password", "!")).thenThrow(new IllegalArgumentException("private"));
        assertThatThrownBy(() -> service.login("seed", "fixture-password"))
                .isInstanceOf(BusinessException.class).hasMessage(ApiError.LOGIN_FAILED.message());
        verify(passwords).matches("fixture-password", "dummy-hash");
        verifyNoInteractions(tokens);
    }

    @Test
    void disabledAccountWithCorrectPasswordCannotIssueToken() {
        when(accounts.byUsername("disabled")).thenReturn(new Account(2L, "disabled", "hash", "虚构",
                UserRole.ORGANIZATION, "DISABLED", 0, "APPROVED"));
        when(passwords.matches("fixture-password", "hash")).thenReturn(true);
        assertThatThrownBy(() -> service.login("disabled", "fixture-password"))
                .isInstanceOf(BusinessException.class).hasMessage(ApiError.FORBIDDEN.message());
        verifyNoInteractions(tokens);
    }
}
