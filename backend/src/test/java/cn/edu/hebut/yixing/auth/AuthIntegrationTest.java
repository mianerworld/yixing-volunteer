package cn.edu.hebut.yixing.auth;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.EmbeddedDatabaseConnection;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY, connection = EmbeddedDatabaseConnection.H2)
@ActiveProfiles("test")
class AuthIntegrationTest {
    private static final String PASSWORD = " fictitious-password-11 ";
    private static final String SECRET = "dGVzdC1vbmx5LXlpeGluZy1rZXktbmV2ZXItdXNlLWluLXByb2R1Y3Rpb24=";
    @Autowired
    private MockMvc mvc;
    @Autowired
    private ObjectMapper json;
    @Autowired
    private JdbcTemplate db;
    @Autowired
    private PasswordEncoder passwords;
    @Autowired
    private DataSource dataSource;

    @BeforeEach
    void schema() throws Exception {
        // Check the actual connection before any DDL, DELETE or fixture updates.
        assertThat(dataSource).isInstanceOf(EmbeddedDatabase.class);
        try (var connection = dataSource.getConnection()) {
            String url = connection.getMetaData().getURL();
            assertThat(url).matches("jdbc:h2:mem:[0-9a-fA-F-]{36}(;.*)?");
        }
        db.execute("CREATE TABLE IF NOT EXISTS user_account (id BIGINT AUTO_INCREMENT PRIMARY KEY,"
                + "username VARCHAR(32) NOT NULL UNIQUE,password_hash VARCHAR(255) NOT NULL,"
                + "display_name VARCHAR(50) NOT NULL,role VARCHAR(20) NOT NULL,"
                + "status VARCHAR(20) DEFAULT 'ACTIVE' NOT NULL,token_version BIGINT DEFAULT 0 NOT NULL,"
                + "verification_status VARCHAR(20) DEFAULT 'UNSUBMITTED' NOT NULL)");
        db.execute("DELETE FROM user_account");
    }

    @Test
    void registersBothRolesWithSaltedHashesAndReturnsOnlySafeViews() throws Exception {
        for (String role : List.of("VOLUNTEER", "ORGANIZATION")) {
            register(role.toLowerCase(), role);
            JsonNode login = login(role.toLowerCase(), PASSWORD);
            assertThat(login.at("/data/tokenType").asText()).isEqualTo("Bearer");
            assertThat(login.at("/data/expiresIn").asLong()).isEqualTo(3600);
            String token = login.at("/data/accessToken").asText();
            var me = mvc.perform(get("/api/users/me").header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.role").value(role))
                    .andExpect(jsonPath("$.data.verificationStatus").value("UNSUBMITTED"))
                    .andExpect(jsonPath("$.data.displayName").value(role.toLowerCase())).andReturn();
            assertThat(me.getResponse().getContentAsString()).doesNotContain(
                    "password", "Hash", "tokenVersion", "contact", PASSWORD);
        }
        var hashes = db.queryForList("SELECT password_hash FROM user_account", String.class);
        assertThat(hashes).hasSize(2).doesNotHaveDuplicates();
        assertThat(hashes).allMatch(hash -> hash.startsWith("{pbkdf2@SpringSecurity_v5_8}")
                && passwords.matches(PASSWORD, hash));
        assertThat(passwords.matches(PASSWORD.trim(), hashes.getFirst())).isFalse();
    }

    @Test
    void rejectsDuplicateAdminAndInvalidInputWithoutCreatingExtraAccounts() throws Exception {
        register("same_user", "VOLUNTEER");
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(input("same_user", PASSWORD, "ORGANIZATION"))))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
        for (Map<String, String> body : List.of(input("admin_user", PASSWORD, "ADMIN"),
                input("bad-name", PASSWORD, "VOLUNTEER"), input("short_pass", "short", "VOLUNTEER"),
                input("long_pass", "x".repeat(129), "VOLUNTEER"))) {
            mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(body))).andExpect(status().isBadRequest());
        }
        assertThat(db.queryForObject("SELECT COUNT(*) FROM user_account", Integer.class)).isEqualTo(1);
    }

    @Test
    void wrongUnknownAndUnsetPasswordsUseSameFailureAndDisabledLoginIsForbidden() throws Exception {
        register("volunteer", "VOLUNTEER");
        for (String name : List.of("volunteer", "not_found")) {
            mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(Map.of("username", name, "password", "wrong"))))
                    .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("LOGIN_FAILED"))
                    .andExpect(jsonPath("$.message").value("账号或密码错误"));
        }
        db.update("UPDATE user_account SET status='DISABLED'");
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", "volunteer", "password", PASSWORD))))
                .andExpect(status().isForbidden());
        db.update("UPDATE user_account SET status='ACTIVE',password_hash='!'");
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", "volunteer", "password", PASSWORD))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsMissingMalformedExpiredWrongIssuerAudienceSignatureAndFutureTokens() throws Exception {
        register("volunteer", "VOLUNTEER");
        long id = db.queryForObject("SELECT id FROM user_account WHERE username='volunteer'", Long.class);
        mvc.perform(get("/api/users/me")).andExpect(status().isUnauthorized());
        String good = login("volunteer", PASSWORD).at("/data/accessToken").asText();
        String otherSecret = java.util.Base64.getEncoder().encodeToString(new byte[32]);
        for (String token : List.of("broken", signed(id, "yixing", "yixing-web", -120, -60, SECRET),
                signed(id, "other", "yixing-web", -10, 60, SECRET),
                signed(id, "yixing", "other", -10, 60, SECRET),
                signed(id, "yixing", "yixing-web", 3600, 7200, SECRET),
                signed(id, "yixing", "yixing-web", -10, 60, otherSecret))) {
            MvcResult result = mvc.perform(get("/api/users/me").header("Authorization", "Bearer " + token))
                    .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                    .andExpect(jsonPath("$.data").isEmpty()).andReturn();
            assertThat(json.readTree(result.getResponse().getContentAsString()).get("requestId").asText())
                    .isEqualTo(result.getResponse().getHeader("X-Request-Id"));
            assertThat(result.getResponse().getContentAsString()).doesNotContain(token, PASSWORD, "Exception");
        }
        mvc.perform(get("/api/users/me").header("Authorization", "Basic " + good))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void disabledRestoredAndChangedRoleInvalidateOldSessionWithoutChangingVerification() throws Exception {
        register("volunteer", "VOLUNTEER");
        db.update("UPDATE user_account SET verification_status='APPROVED'");
        String token = login("volunteer", PASSWORD).at("/data/accessToken").asText();
        db.update("UPDATE user_account SET status='DISABLED',token_version=token_version+1");
        mvc.perform(get("/api/users/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
        db.update("UPDATE user_account SET status='ACTIVE'");
        mvc.perform(get("/api/users/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized());
        String fresh = login("volunteer", PASSWORD).at("/data/accessToken").asText();
        mvc.perform(get("/api/users/me").header("Authorization", "Bearer " + fresh))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.verificationStatus").value("APPROVED"));
        db.update("UPDATE user_account SET role='ORGANIZATION',token_version=token_version+1");
        mvc.perform(get("/api/users/me").header("Authorization", "Bearer " + fresh))
                .andExpect(status().isUnauthorized());
        db.update("DELETE FROM user_account");
        mvc.perform(get("/api/users/me").header("Authorization", "Bearer " + fresh))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsMissingWeakOrInvalidSecretAndInvalidTtl() {
        assertThatThrownBy(() -> new JwtService("", 3600, "yixing", "yixing-web"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new JwtService("not-base64!", 3600, "yixing", "yixing-web"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new JwtService(SECRET, 0, "yixing", "yixing-web"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void oldAuthorizationHeaderDoesNotPreventLoggingInAgain() throws Exception {
        register("volunteer", "VOLUNTEER");
        mvc.perform(post("/api/auth/login").header("Authorization", "Bearer expired")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", "volunteer", "password", PASSWORD))))
                .andExpect(status().isOk());
    }

    private void register(String username, String role) throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(input(username, PASSWORD, role))))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.verificationStatus").value("UNSUBMITTED"))
                .andExpect(jsonPath("$.data.userId").isNumber());
    }

    private JsonNode login(String username, String password) throws Exception {
        var result = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", username, "password", password))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.user.passwordHash").doesNotExist()).andReturn();
        return json.readTree(result.getResponse().getContentAsString());
    }

    private Map<String, String> input(String username, String password, String role) {
        return Map.of("username", username, "password", password, "role", role);
    }

    private String signed(long id, String issuer, String audience, long issued, long expiry, String secret) {
        var encoder = new NimbusJwtEncoder(new ImmutableSecret<>(new SecretKeySpec(
                java.util.Base64.getDecoder().decode(secret), "HmacSHA256")));
        var claims = JwtClaimsSet.builder().issuer(issuer).audience(List.of(audience))
                .subject(Long.toString(id)).issuedAt(Instant.now().plusSeconds(issued))
                .expiresAt(Instant.now().plusSeconds(expiry)).claim("role", "VOLUNTEER").claim("ver", 0L).build();
        return encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims)).getTokenValue();
    }
}
