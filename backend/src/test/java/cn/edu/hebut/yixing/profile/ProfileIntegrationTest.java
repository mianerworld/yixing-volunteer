package cn.edu.hebut.yixing.profile;

import cn.edu.hebut.yixing.auth.AccountMapper;
import cn.edu.hebut.yixing.auth.JwtService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.EmbeddedDatabaseConnection;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@SpringBootTest(properties = "issue14.test-isolation=true")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY, connection = EmbeddedDatabaseConnection.H2)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ProfileIntegrationTest {
    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate db;
    @Autowired private DataSource source;
    @Autowired private AccountMapper accounts;
    @Autowired private JwtService tokens;

    @BeforeAll
    void schema() throws Exception {
        assertThat(source).isInstanceOf(EmbeddedDatabase.class);
        try (var connection = source.getConnection()) {
            assertThat(connection.getMetaData().getURL()).matches("jdbc:h2:mem:[0-9a-fA-F-]{36}(;.*)?");
        }
        db.execute("CREATE TABLE user_account(id BIGINT PRIMARY KEY,username VARCHAR(32),password_hash VARCHAR(255),"
                + "display_name VARCHAR(50),contact VARCHAR(100),role VARCHAR(20),status VARCHAR(20) DEFAULT 'ACTIVE',"
                + "token_version BIGINT DEFAULT 0,verification_status VARCHAR(20) DEFAULT 'APPROVED',"
                + "rejection_reason VARCHAR(500),verification_revision BIGINT DEFAULT 2)");
        db.execute("CREATE TABLE volunteer_profile(user_id BIGINT PRIMARY KEY,real_name VARCHAR(100),"
                + "student_number VARCHAR(100) UNIQUE)");
        db.execute("CREATE TABLE organization_profile(user_id BIGINT PRIMARY KEY,organization_name VARCHAR(200),"
                + "leader_name VARCHAR(100),proof_id BIGINT)");
        db.execute("CREATE TABLE file_asset(id BIGINT PRIMARY KEY,owner_user_id BIGINT,purpose VARCHAR(20),"
                + "storage_key VARCHAR(255),mime_type VARCHAR(100))");
    }

    @BeforeEach
    void reset() {
        for (String table : List.of("volunteer_profile", "organization_profile", "file_asset", "user_account")) {
            db.update("DELETE FROM " + table);
        }
        for (int id = 1; id <= 3; id++) {
            db.update("INSERT INTO user_account(id,username,password_hash,display_name,contact,role)"
                    + " VALUES(?,?,?,?,?,?)",
                    id, "fixture" + id, "private-password-hash", "虚构用户" + id, "private-contact-" + id,
                    id == 1 ? "ADMIN" : id == 2 ? "VOLUNTEER" : "ORGANIZATION");
        }
        db.update("INSERT INTO volunteer_profile VALUES(2,'虚构姓名','TEST14-2')");
        db.update("INSERT INTO organization_profile VALUES(3,'虚构组织','虚构负责人',7)");
        db.update("INSERT INTO file_asset VALUES(7,3,'PROOF','private-proof-key','image/png')");
    }

    private String token(long id) {
        return tokens.issue(accounts.byId(id));
    }

    private List<Map<String, Object>> snapshot() {
        return db.queryForList("SELECT * FROM user_account ORDER BY id");
    }

    private JsonNode call(MockHttpServletRequestBuilder request, Long id, Object body, int status) throws Exception {
        if (id != null) {
            request.header("Authorization", "Bearer " + token(id));
        }
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body));
        }
        var response = mvc.perform(request).andReturn().getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(status);
        assertThat(response.getContentAsString()).doesNotContain("password", "storageKey",
                "private-proof", "tokenVersion", "Exception");
        if (!request.buildRequest(new org.springframework.mock.web.MockServletContext())
                .getRequestURI().contains("verification")) {
            assertThat(response.getContentAsString()).doesNotContain("studentNumber", "proofId");
        }
        return json.readTree(response.getContentAsString()).path("data");
    }

    @Test
    void selfViewHasOnlyOwnContactAndLoginViewStaysSmall() throws Exception {
        for (long id : List.of(2L, 3L)) {
            var view = call(get("/api/users/me/profile"), id, null, 200);
            assertThat(view.size()).isEqualTo(7);
            assertThat(view.path("contact").asText()).isEqualTo("private-contact-" + id);
            assertThat(view.toString()).doesNotContain("private-contact-" + (id == 2 ? 3 : 2));
            assertThat(call(get("/api/users/me"), id, null, 200).size()).isEqualTo(6);
        }
    }

    @Test
    void bothRolesSaveTrimmedFieldsAndReadAgainWithoutResettingVerificationOrSession() throws Exception {
        for (long id : List.of(2L, 3L)) {
            String old = token(id);
            var before = accounts.byId(id);
            var view = call(patch("/api/users/me"), id,
                    Map.of("displayName", " 新显示名 ", "contact", " test@example.invalid "), 200);
            assertThat(view.path("displayName").asText()).isEqualTo("新显示名");
            assertThat(view.path("contact").asText()).isEqualTo("test@example.invalid");
            assertThat(call(get("/api/users/me/profile"), id, null, 200)).isEqualTo(view);
            assertThat(accounts.byId(id).tokenVersion()).isEqualTo(before.tokenVersion());
            assertThat(accounts.byId(id).verificationStatus()).isEqualTo("APPROVED");
            assertThat(db.queryForObject("SELECT verification_revision FROM user_account WHERE id=?", Long.class, id))
                    .isEqualTo(2);
            call(get("/api/users/me").header("Authorization", "Bearer " + old), null, null, 200);
        }
    }

    @Test
    void omittedFieldsStayAndContactCanBeClearedWithoutChangingPendingOrRejectedStatus() throws Exception {
        for (String status : List.of("UNSUBMITTED", "PENDING", "REJECTED")) {
            db.update("UPDATE user_account SET verification_status=?,rejection_reason='虚构原因' WHERE id=2", status);
            call(patch("/api/users/me"), 2L, Map.of("displayName", "仅改显示名"), 200);
            assertThat(call(get("/api/users/me/profile"), 2L, null, 200).path("contact").asText())
                    .isEqualTo("private-contact-2");
            call(patch("/api/users/me"), 2L, Map.of("contact", "   "), 200);
            var current = call(get("/api/users/me/profile"), 2L, null, 200);
            assertThat(current.path("contact").isNull()).isTrue();
            assertThat(current.path("verificationStatus").asText()).isEqualTo(status);
            assertThat(current.path("displayName").asText()).isEqualTo("仅改显示名");
            assertThat(db.queryForObject("SELECT rejection_reason FROM user_account WHERE id=2", String.class))
                    .isEqualTo("虚构原因");
            db.update("UPDATE user_account SET contact='private-contact-2' WHERE id=2");
        }
    }

    @Test
    void invalidTypesLengthsControlsAndMixedPatchNeverPartiallyWrite() throws Exception {
        var before = snapshot();
        for (String body : List.of("{}", "{\"displayName\":null}", "{\"contact\":null}",
                "{\"displayName\":123}", "{\"contact\":false}", "{\"contact\":[]}", "{\"displayName\":{}}")) {
            call(patch("/api/users/me"), 2L, json.readTree(body), 400);
        }
        for (String invalid : List.of("", "  ", "x".repeat(51), "a\nb", "a\u0000b", "a\u007fb", "a\u0085b")) {
            call(patch("/api/users/me"), 2L, Map.of("displayName", invalid, "contact", "would-change"), 400);
        }
        for (String invalid : List.of("x".repeat(101), "a\nb", "a\u007fb")) {
            call(patch("/api/users/me"), 2L, Map.of("displayName", "would-change", "contact", invalid), 400);
        }
        assertThat(snapshot()).isEqualTo(before);
        var response = mvc.perform(patch("/api/users/me").header("Authorization", "Bearer " + token(2))
                .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\" \"}"))
                .andReturn().getResponse();
        assertThat(json.readTree(response.getContentAsString()).path("message").asText()).contains("显示名");
    }

    @Test
    void exactLimitsAndSqlLikeTextAreLiteralData() throws Exception {
        call(patch("/api/users/me"), 2L, Map.of("displayName", "字".repeat(50), "contact", "x".repeat(100)), 200);
        String literal = "<script>alert(1)</script>' OR 1=1 --";
        call(patch("/api/users/me"), 2L, Map.of("displayName", literal), 200);
        assertThat(call(get("/api/users/me/profile"), 2L, null, 200).path("displayName").asText()).isEqualTo(literal);
        assertThat(accounts.byId(3).displayName()).isEqualTo("虚构用户3");
    }

    @Test
    void identityRoleStatusAndRealNameFieldsCannotBeMassAssigned() throws Exception {
        var before = snapshot();
        for (String field : List.of("id", "userId", "username", "role", "status", "verificationStatus",
                "verificationRevision", "tokenVersion", "rejectionReason", "password", "realName",
                "studentNumber", "organizationName", "leaderName", "proofId")) {
            call(patch("/api/users/me"), 2L, Map.of("displayName", "would-change", field, "forbidden"), 400);
        }
        call(patch("/api/users/3"), 2L, Map.of("displayName", "other"), 404);
        call(patch("/api/admin/users/3"), 2L, Map.of("displayName", "other"), 403);
        call(get("/api/users/3/profile"), 2L, null, 404);
        call(get("/api/users/me/profile?userId=3"), 2L, null, 200);
        assertThat(snapshot()).isEqualTo(before);
    }

    @Test
    void anonymousAdminDisabledAndRevokedActorsCannotReadOrWriteProfile() throws Exception {
        var before = snapshot();
        for (Long actor : new Long[]{null, 1L}) {
            int expected = actor == null ? 401 : 403;
            call(get("/api/users/me/profile"), actor, null, expected);
            call(patch("/api/users/me"), actor, Map.of("displayName", "bad"), expected);
        }
        assertThat(snapshot()).isEqualTo(before);
        String old = token(2);
        db.update("UPDATE user_account SET status='DISABLED' WHERE id=2");
        call(get("/api/users/me/profile").header("Authorization", "Bearer " + old), null, null, 403);
        call(patch("/api/users/me").header("Authorization", "Bearer " + old), null,
                Map.of("displayName", "bad"), 403);
        db.update("UPDATE user_account SET status='ACTIVE',token_version=1 WHERE id=2");
        call(get("/api/users/me/profile").header("Authorization", "Bearer " + old), null, null, 401);
        call(patch("/api/users/me").header("Authorization", "Bearer " + old), null,
                Map.of("displayName", "bad"), 401);
        assertThat(accounts.byId(2).displayName()).isEqualTo("虚构用户2");
    }

    @Test
    void realNameResubmissionUsesExistingRevisionAndReturnsToPending() throws Exception {
        call(post("/api/users/me/verification"), 2L,
                Map.of("revision", 2, "realName", "变更姓名", "studentNumber", "TEST14-new"), 201);
        assertThat(accounts.byId(2).verificationStatus()).isEqualTo("PENDING");
        assertThat(db.queryForObject("SELECT verification_revision FROM user_account WHERE id=2", Long.class))
                .isEqualTo(3);
        call(post("/api/users/me/verification"), 2L,
                Map.of("revision", 2, "realName", "旧修订", "studentNumber", "old"), 409);
        call(post("/api/users/me/verification"), 3L,
                Map.of("revision", 2, "organizationName", "新组织", "leaderName", "新负责人", "proofId", 7), 201);
        assertThat(accounts.byId(3).verificationStatus()).isEqualTo("PENDING");
        call(patch("/api/users/me"), 3L, Map.of("displayName", "不影响待审"), 200);
        assertThat(accounts.byId(3).verificationStatus()).isEqualTo("PENDING");
    }

    @Test
    void simultaneousPartialPatchesPreserveBothFields() throws Exception {
        try (var executor = Executors.newFixedThreadPool(2)) {
            var jobs = List.<java.util.concurrent.Callable<JsonNode>>of(
                    () -> call(patch("/api/users/me"), 2L, Map.of("displayName", "并发显示名"), 200),
                    () -> call(patch("/api/users/me"), 2L, Map.of("contact", "concurrent@example.invalid"), 200));
            for (var result : executor.invokeAll(jobs)) {
                result.get();
            }
        }
        var view = call(get("/api/users/me/profile"), 2L, null, 200);
        assertThat(view.path("displayName").asText()).isEqualTo("并发显示名");
        assertThat(view.path("contact").asText()).isEqualTo("concurrent@example.invalid");
    }
}
