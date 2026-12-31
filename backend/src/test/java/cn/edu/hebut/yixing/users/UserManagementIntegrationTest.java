package cn.edu.hebut.yixing.users;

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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

@SpringBootTest(properties = "issue13.test-isolation=true")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY, connection = EmbeddedDatabaseConnection.H2)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class UserManagementIntegrationTest {
    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate db;
    @Autowired private DataSource source;
    @Autowired private AccountMapper accounts;
    @Autowired private JwtService tokens;
    @Autowired private PasswordEncoder passwords;
    private String hash;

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
        db.execute("CREATE TABLE file_asset(id BIGINT PRIMARY KEY,owner_user_id BIGINT,purpose VARCHAR(20),"
                + "storage_key VARCHAR(255),mime_type VARCHAR(100))");
        db.execute("CREATE TABLE volunteer_profile(user_id BIGINT PRIMARY KEY,real_name VARCHAR(100),"
                + "student_number VARCHAR(100) UNIQUE,FOREIGN KEY(user_id) REFERENCES user_account(id))");
        db.execute("CREATE TABLE organization_profile(user_id BIGINT PRIMARY KEY,organization_name VARCHAR(200),"
                + "leader_name VARCHAR(100),proof_id BIGINT,FOREIGN KEY(user_id) REFERENCES user_account(id))");
        db.execute("CREATE TABLE activity(id BIGINT PRIMARY KEY,organization_id BIGINT,"
                + "FOREIGN KEY(organization_id) REFERENCES organization_profile(user_id))");
        db.execute("CREATE TABLE registration(id BIGINT PRIMARY KEY,activity_id BIGINT,volunteer_id BIGINT,"
                + "handled_by BIGINT,FOREIGN KEY(volunteer_id) REFERENCES volunteer_profile(user_id),"
                + "FOREIGN KEY(handled_by) REFERENCES organization_profile(user_id))");
        db.execute("CREATE TABLE service_record(id BIGINT PRIMARY KEY,confirmed_by BIGINT)");
        db.execute("CREATE TABLE activity_review_application(id BIGINT PRIMARY KEY,reviewer_id BIGINT)");
        db.execute("CREATE TABLE activity_image(file_id BIGINT)");
        db.execute("CREATE TABLE user_role_change(id BIGINT AUTO_INCREMENT PRIMARY KEY,"
                + "user_id BIGINT,changed_by BIGINT,"
                + "from_role VARCHAR(20),to_role VARCHAR(20),previous_verification_status VARCHAR(20),"
                + "previous_rejection_reason VARCHAR(500),previous_profile_json CLOB,"
                + "FOREIGN KEY(user_id) REFERENCES user_account(id),"
                + "FOREIGN KEY(changed_by) REFERENCES user_account(id))");
        hash = passwords.encode("Issue13-Fictitious-Password!");
    }

    @BeforeEach
    void reset() {
        for (String table : List.of("user_role_change", "activity_image", "activity_review_application",
                "service_record", "registration", "activity", "organization_profile", "volunteer_profile",
                "file_asset", "user_account")) {
            db.update("DELETE FROM " + table);
        }
        for (int id = 1; id <= 6; id++) {
            String role = id == 1 || id == 6 ? "ADMIN" : id % 2 == 0 ? "VOLUNTEER" : "ORGANIZATION";
            db.update("INSERT INTO user_account(id,username,password_hash,display_name,contact,role)"
                    + " VALUES(?,?,?,?,?,?)",
                    id, "fixture" + id, hash, "虚构用户" + id, "private-contact", role);
        }
        for (int id : List.of(2, 4)) {
            db.update("INSERT INTO volunteer_profile VALUES(?,?,?)", id, "虚构姓名" + id, "TEST13-" + id);
        }
        for (int id : List.of(3, 5)) {
            db.update("INSERT INTO organization_profile VALUES(?,?,?,NULL)", id, "虚构组织" + id, "虚构负责人");
        }
    }

    private String token(long id) {
        return tokens.issue(accounts.byId(id));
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
        return json.readTree(response.getContentAsByteArray()).path("data");
    }

    private Map<String, String> role(String from, String to) {
        return Map.of("role", to, "expectedRole", from);
    }

    @Test
    void listFiltersPaginationAndLiteralSearchReturnOnlySafeOrdinaryAccounts() throws Exception {
        var page = call(get("/api/admin/users?pageSize=2"), 1L, null, 200);
        assertThat(page.path("total").asLong()).isEqualTo(4);
        assertThat(page.path("items").size()).isEqualTo(2);
        assertThat(page.path("items").get(0).size()).isEqualTo(6);
        assertThat(page.toString()).doesNotContain("password", "contact", "realName", "studentNumber", "tokenVersion");
        assertThat(call(get("/api/admin/users?page=2&pageSize=2"), 1L, null, 200)
                .path("items").get(0).path("id").asLong()).isEqualTo(4);
        db.update("UPDATE user_account SET status='DISABLED',display_name='虚构100%组织' WHERE id=3");
        assertThat(call(get("/api/admin/users?role=ORGANIZATION&status=DISABLED"), 1L, null, 200)
                .path("total").asLong()).isEqualTo(1);
        assertThat(call(get("/api/admin/users").param("keyword", "%"), 1L, null, 200)
                .path("total").asLong()).isEqualTo(1);
        assertThat(call(get("/api/admin/users").param("keyword", "' OR 1=1 --"), 1L, null, 200)
                .path("total").asLong()).isZero();
        for (String query : List.of("role=ADMIN", "status=PENDING", "page=0", "pageSize=101", "page=no")) {
            call(get("/api/admin/users?" + query), 1L, null, 400);
        }
        call(get("/api/admin/users").param("keyword", "x".repeat(101)), 1L, null, 400);
    }

    @Test
    void anonymousAndOrdinaryUsersCannotReadEditChangeRoleOrEscalate() throws Exception {
        call(get("/api/admin/users"), null, null, 401);
        for (long id : List.of(2L, 3L)) {
            call(get("/api/admin/users"), id, null, 403);
            call(patch("/api/admin/users/4"), id, Map.of("displayName", "changed"), 403);
            call(put("/api/admin/users/4/role"), id, role("VOLUNTEER", "ORGANIZATION"), 403);
            call(patch("/api/admin/users/" + id), id, Map.of("status", "DISABLED", "expectedStatus", "ACTIVE"), 403);
        }
        assertThat(db.queryForObject("SELECT display_name FROM user_account WHERE id=4", String.class))
                .isEqualTo("虚构用户4");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM user_account WHERE token_version<>0", Long.class)).isZero();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM user_role_change", Long.class)).isZero();
    }

    @Test
    void administratorEditsOnlyDisplayNameAndCannotMutateAnyAdministrator() throws Exception {
        assertThat(call(patch("/api/admin/users/2"), 1L, Map.of("displayName", " 新显示名 "), 200)
                .path("displayName").asText()).isEqualTo("新显示名");
        assertThat(accounts.byId(2).tokenVersion()).isZero();
        for (Map<String, Object> input : List.<Map<String, Object>>of(Map.of(), Map.of("displayName", " "),
                Map.of("displayName", "x".repeat(51)), Map.of("displayName", "x\ny"), Map.of("role", "ADMIN"),
                Map.of("verificationStatus", "APPROVED"), Map.of("passwordHash", "x"),
                Map.of("status", "DISABLED"), Map.of("status", "INVALID", "expectedStatus", "ACTIVE"),
                Map.of("expectedStatus", "ACTIVE"), Map.of("displayName", 123))) {
            call(patch("/api/admin/users/2"), 1L, input, 400);
        }
        call(patch("/api/admin/users/1"), 1L, Map.of("displayName", "x"), 403);
        call(put("/api/admin/users/6/role"), 1L, role("VOLUNTEER", "ORGANIZATION"), 403);
        call(patch("/api/admin/users/999"), 1L, Map.of("displayName", "x"), 404);
        call(patch("/api/admin/users/0"), 1L, Map.of("displayName", "x"), 400);
    }

    @Test
    void disableAndRestoreBothRolesRevokeOldSessionsAndPreserveVerification() throws Exception {
        for (long id : List.of(2L, 3L)) {
            String old = token(id);
            call(patch("/api/admin/users/" + id), 1L,
                    Map.of("status", "DISABLED", "expectedStatus", "ACTIVE"), 200);
            call(get("/api/users/me").header("Authorization", "Bearer " + old), null, null, 403);
            call(post("/api/auth/login"), null,
                    Map.of("username", "fixture" + id, "password", "Issue13-Fictitious-Password!"), 403);
            call(patch("/api/admin/users/" + id), 1L,
                    Map.of("status", "DISABLED", "expectedStatus", "DISABLED"), 200);
            assertThat(accounts.byId(id).tokenVersion()).isEqualTo(1);
            call(patch("/api/admin/users/" + id), 1L,
                    Map.of("status", "ACTIVE", "expectedStatus", "DISABLED"), 200);
            call(get("/api/users/me").header("Authorization", "Bearer " + old), null, null, 401);
            var login = call(post("/api/auth/login"), null,
                    Map.of("username", "fixture" + id, "password", "Issue13-Fictitious-Password!"), 200);
            call(get("/api/users/me").header("Authorization", "Bearer "
                    + login.path("accessToken").asText()), null, null, 200);
            assertThat(accounts.byId(id).verificationStatus()).isEqualTo("APPROVED");
            assertThat(accounts.byId(id).tokenVersion()).isEqualTo(1);
        }
    }

    @Test
    void roleTransitionArchivesBothProfilesResetsVerificationAndRevokesSession() throws Exception {
        db.update("UPDATE user_account SET verification_status='REJECTED',rejection_reason='虚构退回原因' WHERE id=3");
        db.update("INSERT INTO file_asset VALUES(7,3,'PROOF','proof/private.png','image/png')");
        db.update("UPDATE organization_profile SET proof_id=7 WHERE user_id=3");
        for (long id : List.of(2L, 3L)) {
            String old = token(id);
            String from = id == 2 ? "VOLUNTEER" : "ORGANIZATION";
            String to = id == 2 ? "ORGANIZATION" : "VOLUNTEER";
            var result = call(put("/api/admin/users/" + id + "/role"), 1L, role(from, to), 200);
            assertThat(result.path("verificationStatus").asText()).isEqualTo("UNSUBMITTED");
            assertThat(result.path("role").asText()).isEqualTo(to);
            assertThat(result.toString()).doesNotContain("realName", "proofId");
            assertThat(accounts.byId(id).tokenVersion()).isEqualTo(1);
            assertThat(db.queryForObject("SELECT verification_revision FROM user_account WHERE id=?", Long.class, id))
                    .isEqualTo(3);
            assertThat(db.queryForObject("SELECT COUNT(*) FROM volunteer_profile WHERE user_id=?", Long.class, id))
                    .isZero();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM organization_profile WHERE user_id=?", Long.class, id))
                    .isZero();
            call(get("/api/users/me").header("Authorization", "Bearer " + old), null, null, 401);
            call(put("/api/admin/users/" + id + "/role"), 1L, role(to, to), 200);
            assertThat(accounts.byId(id).tokenVersion()).isEqualTo(1);
        }
        var snapshot = json.readTree(db.queryForObject(
                "SELECT previous_profile_json FROM user_role_change WHERE user_id=3", String.class));
        assertThat(snapshot.path("proofId").asLong()).isEqualTo(7);
        assertThat(snapshot.path("rejectionReason").asText()).isEqualTo("虚构退回原因");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM file_asset WHERE id=7", Long.class)).isEqualTo(1);
        call(get("/api/users/me/verification"), 3L, null, 200);
    }

    @Test
    void linkedAccountsCannotChangeRoleAndStaleOrInvalidInputsHaveNoEffect() throws Exception {
        db.update("INSERT INTO activity VALUES(10,3)");
        db.update("INSERT INTO registration VALUES(20,10,2,5)");
        db.update("INSERT INTO service_record VALUES(30,5)");
        for (long id : List.of(2L, 3L, 5L)) {
            call(put("/api/admin/users/" + id + "/role"), 1L,
                    role(id == 2 ? "VOLUNTEER" : "ORGANIZATION", id == 2 ? "ORGANIZATION" : "VOLUNTEER"), 409);
        }
        call(put("/api/admin/users/4/role"), 1L, role("VOLUNTEER", "ADMIN"), 400);
        call(put("/api/admin/users/4/role"), 1L, role("ORGANIZATION", "VOLUNTEER"), 409);
        call(put("/api/admin/users/4/role"), 1L, Map.of("role", "ORGANIZATION"), 400);
        call(patch("/api/admin/users/4"), 1L, Map.of("status", "ACTIVE", "expectedStatus", "DISABLED"), 409);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM user_role_change", Long.class)).isZero();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM registration", Long.class)).isEqualTo(1);
    }

    @Test
    void roleWriteFailureRollsBackArchiveAndProfileDeletion() throws Exception {
        db.execute("ALTER TABLE user_account ADD CONSTRAINT role_failure CHECK(NOT(id=4 AND role='ORGANIZATION'))");
        try {
            call(put("/api/admin/users/4/role"), 1L, role("VOLUNTEER", "ORGANIZATION"), 409);
            assertThat(accounts.byId(4).role().name()).isEqualTo("VOLUNTEER");
            assertThat(accounts.byId(4).tokenVersion()).isZero();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM user_role_change", Long.class)).isZero();
            assertThat(db.queryForObject("SELECT student_number FROM volunteer_profile WHERE user_id=4", String.class))
                    .isEqualTo("TEST13-4");
        } finally {
            db.execute("ALTER TABLE user_account DROP CONSTRAINT role_failure");
        }
    }

    @Test
    void concurrentAdministratorsDisableOnceAndRejectStaleDecision() throws Exception {
        try (var executor = Executors.newFixedThreadPool(2)) {
            var tasks = List.<java.util.concurrent.Callable<Integer>>of(() -> disable(1), () -> disable(6));
            var results = executor.invokeAll(tasks);
            assertThat(List.of(results.get(0).get(), results.get(1).get())).containsExactlyInAnyOrder(200, 409);
        }
        assertThat(accounts.byId(4).tokenVersion()).isEqualTo(1);
    }

    private int disable(long actor) throws Exception {
        return mvc.perform(patch("/api/admin/users/4").header("Authorization", "Bearer " + token(actor))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"DISABLED\",\"expectedStatus\":\"ACTIVE\"}"))
                .andReturn().getResponse().getStatus();
    }
}
