package cn.edu.hebut.yixing.system;

import java.sql.SQLException;
import java.util.List;
import java.util.Map;

import cn.edu.hebut.yixing.auth.AccountMapper;
import cn.edu.hebut.yixing.auth.JwtService;
import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.security.CurrentUser;
import cn.edu.hebut.yixing.security.CurrentUserProvider;
import cn.edu.hebut.yixing.security.SecurityConfiguration;
import cn.edu.hebut.yixing.security.UserRole;
import cn.edu.hebut.yixing.system.controller.SystemController;
import cn.edu.hebut.yixing.system.service.SystemStatusService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.BadSqlGrammarException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {SystemController.class, SystemWebTest.TestController.class})
@Import({SecurityConfiguration.class, RequestIdFilter.class, CurrentUserProvider.class,
    SystemWebTest.TestController.class})
class SystemWebTest {
    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private SystemStatusService service;

    @MockitoBean
    private JwtService tokens;

    @MockitoBean
    private AccountMapper accounts;

    @Test
    void healthReturnsUnifiedJsonAndServerGeneratedRequestIds() throws Exception {
        MvcResult first = mvc.perform(get("/api/system/health").header("X-Request-Id", "untrusted-client-value"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("OK"))
                .andExpect(jsonPath("$.data.status").value("UP"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andReturn();
        String id = first.getResponse().getHeader("X-Request-Id");
        assertThat(id).matches("[0-9a-f-]{36}");
        assertThat(first.getResponse().getContentAsString()).contains(id);
        MvcResult second = mvc.perform(get("/api/system/health")).andReturn();
        assertThat(second.getResponse().getHeader("X-Request-Id")).isNotEqualTo(id);
        assertThat(MDC.get("requestId")).isNull();
    }

    @Test
    void validatesMissingBlankAndOverlongEchoParameters() throws Exception {
        for (String path : List.of("/api/system/echo", "/api/system/echo?message=",
                "/api/system/echo?message=" + "x".repeat(65))) {
            mvc.perform(get(path)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("BAD_REQUEST"))
                    .andExpect(jsonPath("$.data").isEmpty())
                    .andExpect(jsonPath("$.requestId").isNotEmpty());
        }
        mvc.perform(get("/api/system/echo").param("message", "公益服务"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.message").value("公益服务"));
    }

    @Test
    void ignoresForgedHeadersAndInvalidBearerTokens() throws Exception {
        when(tokens.decode("invalid-token"))
                .thenThrow(new org.springframework.security.oauth2.jwt.JwtException("invalid token"));
        mvc.perform(get("/api/users/me").header("X-User-Id", "1").header("X-Role", "ADMIN")
                        .header("Authorization", "Bearer invalid-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.requestId").isNotEmpty());
    }

    @Test
    void authorizesOnlyTheTypedAuthenticatedIdentity() throws Exception {
        mvc.perform(get("/api/system/test/admin")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/system/test/admin").with(authentication(identity(UserRole.VOLUNTEER))))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(get("/api/system/test/admin").with(authentication(identity(UserRole.ADMIN))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.userId").value(11));
    }

    @Test
    void sanitizesDatabaseAndUnexpectedErrors() throws Exception {
        String sensitive = "SELECT password FROM mysql.user; local-secret";
        when(service.databaseStatus()).thenThrow(new DataAccessResourceFailureException(sensitive),
                new TransientDataAccessResourceException(sensitive));
        for (int attempt = 0; attempt < 2; attempt++) {
            MvcResult database = mvc.perform(get("/api/system/database"))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.code").value("DATABASE_UNAVAILABLE"))
                    .andExpect(jsonPath("$.data").isEmpty())
                    .andExpect(jsonPath("$.requestId").isNotEmpty()).andReturn();
            jsonPath("$.requestId").value(database.getResponse().getHeader("X-Request-Id")).match(database);
            assertThat(database.getResponse().getContentAsString())
                    .doesNotContain("SELECT", "local-secret", "mysql.user", "stackTrace");
        }
        MvcResult unexpected = mvc.perform(get("/api/system/test/unexpected"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_ERROR")).andReturn();
        assertThat(unexpected.getResponse().getContentAsString()).doesNotContain("password", "stackTrace", "private");
    }

    @Test
    void treatsSqlErrorsAsSanitizedInternalErrorsInsteadOfDatabaseOutages() throws Exception {
        when(service.databaseStatus()).thenThrow(new BadSqlGrammarException("private-task",
                "SELECT password FROM private_table", new SQLException("local-secret SQL syntax error")));
        MvcResult result = mvc.perform(get("/api/system/database"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
                .andExpect(jsonPath("$.data").isEmpty())
                .andExpect(jsonPath("$.requestId").isNotEmpty()).andReturn();
        jsonPath("$.requestId").value(result.getResponse().getHeader("X-Request-Id")).match(result);
        assertThat(result.getResponse().getContentAsString()).doesNotContain("SELECT", "password",
                "private", "local-secret", "SQL syntax error", "BadSqlGrammarException", "stackTrace");
    }

    @Test
    void preservesBusinessConflictStatus() throws Exception {
        mvc.perform(get("/api/system/test/conflict")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));
    }

    @Test
    void returnsUnifiedErrorsForMissingPathsAndUnsupportedMethods() throws Exception {
        mvc.perform(get("/api/system/missing")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        mvc.perform(post("/api/system/health")).andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"));
    }

    @Test
    void handlesMalformedAndInvalidJsonWithoutEchoingBody() throws Exception {
        mvc.perform(post("/api/system/test/body").contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BAD_REQUEST"));
        mvc.perform(post("/api/system/test/body").contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BAD_REQUEST"));
        mvc.perform(post("/api/system/test/body").contentType(MediaType.TEXT_PLAIN).content("private-value"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
    }

    private UsernamePasswordAuthenticationToken identity(UserRole role) {
        return UsernamePasswordAuthenticationToken.authenticated(new CurrentUser(11, role, 2), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }

    @RestController
    @RequestMapping("/api/system/test")
    static class TestController {
        private final CurrentUserProvider users;

        TestController(CurrentUserProvider users) {
            this.users = users;
        }

        @GetMapping("/admin")
        Map<String, Long> admin() {
            return Map.of("userId", users.requireRole(UserRole.ADMIN).userId());
        }

        @GetMapping("/unexpected")
        void unexpected() {
            throw new IllegalStateException("private password details");
        }

        @GetMapping("/conflict")
        void conflict() {
            throw new BusinessException(ApiError.CONFLICT);
        }

        @PostMapping(value = "/body", consumes = MediaType.APPLICATION_JSON_VALUE)
        Input body(@Valid @RequestBody Input input) {
            return input;
        }

        record Input(@NotBlank String name) { }
    }
}
