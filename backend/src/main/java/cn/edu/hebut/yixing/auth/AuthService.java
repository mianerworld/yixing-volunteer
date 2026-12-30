package cn.edu.hebut.yixing.auth;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.security.UserRole;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
    private final AccountMapper accounts;
    private final PasswordEncoder passwords;
    private final JwtService tokens;
    private final String dummyHash;

    public AuthService(AccountMapper accounts, PasswordEncoder passwords, JwtService tokens) {
        this.accounts = accounts;
        this.passwords = passwords;
        this.tokens = tokens;
        this.dummyHash = passwords.encode("dummy-password-never-an-account");
    }

    @Transactional
    public Registration register(String username, String password, String role) {
        if (!"VOLUNTEER".equals(role) && !"ORGANIZATION".equals(role)) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        try {
            accounts.insert(username, passwords.encode(password), role);
        } catch (DuplicateKeyException exception) {
            throw new BusinessException(ApiError.USERNAME_TAKEN);
        }
        Account account = accounts.byUsername(username);
        return new Registration(account.id(), account.role(), account.verificationStatus());
    }

    public Login login(String username, String password) {
        Account account = accounts.byUsername(username);
        String hash = account == null ? dummyHash : account.passwordHash();
        boolean matches;
        try {
            matches = passwords.matches(password, hash);
        } catch (IllegalArgumentException exception) {
            // Seeded accounts use ! until a password is explicitly provisioned
            passwords.matches(password, dummyHash);
            matches = false;
        }
        if (!matches || account == null) {
            throw new BusinessException(ApiError.LOGIN_FAILED);
        }
        if (!"ACTIVE".equals(account.status())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
        return new Login(tokens.issue(account), "Bearer", tokens.ttlSeconds(), account.view());
    }

    public Account.UserView current(long id) {
        Account account = accounts.byId(id);
        if (account == null) {
            throw new BusinessException(ApiError.UNAUTHORIZED);
        }
        return account.view();
    }

    public record Registration(long userId, UserRole role, String verificationStatus) { }
    public record Login(String accessToken, String tokenType, long expiresIn, Account.UserView user) { }
}
