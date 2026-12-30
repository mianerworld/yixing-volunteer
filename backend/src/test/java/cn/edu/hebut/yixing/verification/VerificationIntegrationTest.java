package cn.edu.hebut.yixing.verification;

import cn.edu.hebut.yixing.auth.AccountMapper;
import cn.edu.hebut.yixing.auth.JwtService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import javax.imageio.ImageIO;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterAll;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY, connection = EmbeddedDatabaseConnection.H2)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class VerificationIntegrationTest {
    private static final Path DIRECTORY = directory();
    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate db;
    @Autowired private DataSource source;
    @Autowired private AccountMapper accounts;
    @Autowired private JwtService tokens;

    private static Path directory() {
        try {
            return Files.createTempDirectory("yixing-verification-test-");
        } catch (java.io.IOException error) {
            throw new IllegalStateException(error);
        }
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("verification.proofs.directory", DIRECTORY::toString);
        registry.add("verification.proofs.max-bytes", () -> 1048576);
    }

    @BeforeAll
    void schema() throws Exception {
        assertThat(source).isInstanceOf(EmbeddedDatabase.class);
        try (var connection = source.getConnection()) {
            assertThat(connection.getMetaData().getURL()).matches("jdbc:h2:mem:[0-9a-fA-F-]{36}(;.*)?");
        }
        db.execute("CREATE TABLE user_account(id BIGINT PRIMARY KEY,username VARCHAR(32),password_hash VARCHAR(255),"
                + "display_name VARCHAR(50),role VARCHAR(20),status VARCHAR(20) DEFAULT 'ACTIVE',"
                + "token_version BIGINT DEFAULT 0,verification_status VARCHAR(20) DEFAULT 'UNSUBMITTED',"
                + "rejection_reason VARCHAR(500),verification_revision BIGINT DEFAULT 0)");
        db.execute("CREATE TABLE file_asset(id BIGINT AUTO_INCREMENT PRIMARY KEY,owner_user_id BIGINT,"
                + "purpose VARCHAR(20),storage_key VARCHAR(255) UNIQUE,mime_type VARCHAR(100),"
                + "UNIQUE(owner_user_id,id),FOREIGN KEY(owner_user_id) REFERENCES user_account(id))");
        db.execute("CREATE TABLE volunteer_profile(user_id BIGINT PRIMARY KEY,real_name VARCHAR(100),"
                + "student_number VARCHAR(100) UNIQUE,FOREIGN KEY(user_id) REFERENCES user_account(id))");
        db.execute("CREATE TABLE organization_profile(user_id BIGINT PRIMARY KEY,organization_name VARCHAR(200),"
                + "leader_name VARCHAR(100),proof_id BIGINT,FOREIGN KEY(user_id) REFERENCES user_account(id),"
                + "FOREIGN KEY(user_id,proof_id) REFERENCES file_asset(owner_user_id,id))");
    }

    @BeforeEach
    void reset() throws Exception {
        db.update("DELETE FROM organization_profile");
        db.update("DELETE FROM volunteer_profile");
        db.update("DELETE FROM file_asset");
        db.update("DELETE FROM user_account");
        for (int id = 1; id <= 5; id++) {
            String role = id == 1 ? "ADMIN" : id % 2 == 0 ? "VOLUNTEER" : "ORGANIZATION";
            db.update("INSERT INTO user_account(id,username,password_hash,display_name,role) VALUES(?,?,?, ?,?)",
                    id, "fixture" + id, "!", "虚构测试", role);
        }
        try (var files = Files.list(DIRECTORY)) {
            for (Path file : files.toList()) {
                Files.delete(file);
            }
        }
    }

    @AfterAll
    void cleanup() throws Exception {
        try (var files = Files.list(DIRECTORY)) {
            for (Path file : files.toList()) {
                Files.delete(file);
            }
        }
        Files.delete(DIRECTORY);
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

    private Map<String, Object> input(long id, long revision) throws Exception {
        return id == 2 ? Map.of("revision", revision, "realName", "虚构姓名", "studentNumber", "TEST-12")
                : Map.of("revision", revision, "organizationName", "虚构公益组织", "leaderName", "虚构负责人",
                        "proofId", upload(id, "image/png", image("png"), 201));
    }

    private byte[] image(String format) throws Exception {
        var output = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(20, 20, BufferedImage.TYPE_INT_RGB), format, output);
        return output.toByteArray();
    }

    private long upload(long id, String mime, byte[] bytes, int status) throws Exception {
        var file = new MockMultipartFile("file", "../../same-name.png", mime, bytes);
        var response = mvc.perform(multipart("/api/files/proofs").file(file)
                .header("Authorization", "Bearer " + token(id))).andReturn().getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(status);
        return status == 201 ? json.readTree(response.getContentAsByteArray()).at("/data/proofId").asLong() : 0;
    }

    @Test
    void bothRolesSubmitRejectViewReasonResubmitApproveAndChangeAgain() throws Exception {
        for (long id : List.of(2L, 3L)) {
            call(get("/api/users/me/verification"), id, null, 200).path("verificationStatus").asText();
            var first = input(id, 0);
            assertThat(call(post("/api/users/me/verification"), id, first, 201)
                    .path("verificationStatus").asText()).isEqualTo("PENDING");
            call(post("/api/users/me/verification"), id, first, 409);
            call(patch("/api/admin/users/" + id + "/verification"), 1L,
                    Map.of("revision", 1, "decision", "REJECTED", "reason", "请补充虚构资料"), 200);
            assertThat(call(get("/api/users/me/verification"), id, null, 200).path("rejectionReason").asText())
                    .isEqualTo("请补充虚构资料");
            call(post("/api/users/me/verification"), id, input(id, 1), 201);
            call(patch("/api/admin/users/" + id + "/verification"), 1L,
                    Map.of("revision", 1, "decision", "APPROVED"), 409);
            call(patch("/api/admin/users/" + id + "/verification"), 1L,
                    Map.of("revision", 2, "decision", "APPROVED"), 200);
            var current = call(get("/api/users/me"), id, null, 200);
            assertThat(current.path("verificationStatus").asText()).isEqualTo("APPROVED");
            assertThat(current.toString()).doesNotContain("realName", "studentNumber", "proofId", "password");
            call(post("/api/users/me/verification"), id, input(id, 2), 201);
            assertThat(call(get("/api/users/me"), id, null, 200).path("verificationStatus").asText())
                    .isEqualTo("PENDING");
        }
    }

    @Test
    void unauthorizedForeignAndMassAssignmentRequestsDoNotWrite() throws Exception {
        call(get("/api/users/me/verification"), null, null, 401);
        call(get("/api/admin/verifications"), 2L, null, 403);
        call(get("/api/admin/users/3/verification"), 2L, null, 403);
        call(post("/api/users/me/verification"), 1L, input(2, 0), 403);
        call(post("/api/users/me/verification"), 2L,
                Map.of("revision", 0, "realName", "虚构", "studentNumber", "123", "role", "ADMIN"), 400);
        call(patch("/api/admin/users/2/verification"), 2L,
                Map.of("revision", 0, "decision", "APPROVED"), 403);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM volunteer_profile", Integer.class)).isZero();
        assertThat(accounts.byId(2).verificationStatus()).isEqualTo("UNSUBMITTED");
    }

    @Test
    void invalidFieldsAndDuplicateStudentNumbersRollbackWithoutChangingState() throws Exception {
        for (Object body : List.of(Map.of("revision", 0),
                Map.of("revision", 0, "realName", "x".repeat(101), "studentNumber", "123"),
                Map.of("revision", 0, "realName", " ", "studentNumber", "123"),
                Map.of("revision", 0, "realName", "虚构", "studentNumber", "123", "proofId", 1))) {
            call(post("/api/users/me/verification"), 2L, body, 400);
        }
        call(post("/api/users/me/verification"), 2L, input(2, 0), 201);
        db.update("UPDATE user_account SET role='VOLUNTEER' WHERE id=4");
        call(post("/api/users/me/verification"), 4L, input(2, 0), 409);
        assertThat(accounts.byId(4).verificationStatus()).isEqualTo("UNSUBMITTED");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM volunteer_profile", Integer.class)).isEqualTo(1);
    }

    @Test
    void adminFiltersRejectInvalidInputAndRequiresPendingRevisionAndReason() throws Exception {
        call(post("/api/users/me/verification"), 2L, input(2, 0), 201);
        call(patch("/api/admin/users/2/verification"), 1L, Map.of("revision", 1, "decision", "REJECTED"), 400);
        call(patch("/api/admin/users/2/verification"), 1L, Map.of("revision", 1, "decision", "UNKNOWN"), 400);
        assertThat(call(get("/api/admin/verifications?role=VOLUNTEER"), 1L, null, 200)
                .path("total").asLong()).isEqualTo(1);
        call(get("/api/admin/verifications?status=INVALID"), 1L, null, 400);
        call(get("/api/admin/verifications?page=0"), 1L, null, 400);
        call(get("/api/admin/users/-1/verification"), 1L, null, 400);
        call(get("/api/files/proofs/-1"), 3L, null, 400);
        call(post("/api/users/me/verification"), 4L,
                Map.of("realName", "虚构", "studentNumber", "123"), 400);
        call(get("/api/admin/users/999/verification"), 1L, null, 404);
        call(get("/api/admin/users/1/verification"), 1L, null, 403);
        call(patch("/api/admin/users/2/verification"), 1L, Map.of("revision", 1, "decision", "APPROVED"), 200);
        call(patch("/api/admin/users/2/verification"), 1L, Map.of("revision", 1, "decision", "APPROVED"), 409);
    }

    @Test
    void proofFilesArePrivateHaveSafeHeadersAndCannotBeUsedByAnotherOrganization() throws Exception {
        long proof = upload(3, "image/png", image("png"), 201);
        long second = upload(3, "image/jpeg", image("jpeg"), 201);
        assertThat(second).isNotEqualTo(proof);
        var read = mvc.perform(get("/api/files/proofs/" + proof)
                .header("Authorization", "Bearer " + token(3))).andReturn().getResponse();
        assertThat(read.getStatus()).isEqualTo(200);
        assertThat(read.getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(read.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(read.getHeader("Content-Disposition")).doesNotContain("same-name").contains("attachment");
        assertThat(read.getContentAsByteArray()).isEqualTo(image("png"));
        mvc.perform(get("/api/files/proofs/" + proof).header("Authorization", "Bearer " + token(1)))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
        call(get("/api/files/proofs/" + proof), null, null, 401);
        call(get("/api/files/proofs/" + proof), 5L, null, 403);
        call(post("/api/users/me/verification"), 5L,
                Map.of("revision", 0, "organizationName", "虚构", "leaderName", "虚构", "proofId", proof), 403);
        call(get("/api/files/proofs/9999"), 3L, null, 404);
        try (var files = Files.list(DIRECTORY)) {
            assertThat(files.count()).isEqualTo(2);
        }
    }

    @Test
    void invalidProofsAndWrongPurposeAreRejected() throws Exception {
        upload(2, "image/png", image("png"), 403);
        upload(3, "image/png", new byte[0], 400);
        upload(3, "image/png", "<svg onload='x()'/>".getBytes(), 415);
        upload(3, "image/jpeg", image("png"), 415);
        upload(3, "image/png", new byte[1048577], 413);
        long proof = upload(3, "image/png", image("png"), 201);
        db.update("UPDATE file_asset SET purpose='DESCRIPTION' WHERE id=?", proof);
        call(get("/api/files/proofs/" + proof), 1L, null, 404);
        call(post("/api/users/me/verification"), 3L,
                Map.of("revision", 0, "organizationName", "虚构", "leaderName", "虚构", "proofId", proof), 403);
    }

    @Test
    void failedAssetInsertCleansDiskFileOnTransactionRollback() throws Exception {
        db.execute("ALTER TABLE file_asset ADD CONSTRAINT fail_insert CHECK(id < 0)");
        try {
            upload(3, "image/png", image("png"), 500);
            try (var files = Files.list(DIRECTORY)) {
                assertThat(files.count()).isZero();
            }
            assertThat(db.queryForObject("SELECT COUNT(*) FROM file_asset", Integer.class)).isZero();
        } finally {
            db.execute("ALTER TABLE file_asset DROP CONSTRAINT fail_insert");
        }
    }

    @Test
    void competingSubmissionsOnlyAcceptOneRevision() throws Exception {
        var body = input(2, 0);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> mvc.perform(post("/api/users/me/verification")
                    .header("Authorization", "Bearer " + token(2)).contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsBytes(body))).andReturn().getResponse().getStatus());
            var second = pool.submit(() -> mvc.perform(post("/api/users/me/verification")
                    .header("Authorization", "Bearer " + token(2)).contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsBytes(body))).andReturn().getResponse().getStatus());
            assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(201, 409);
        }
        assertThat(db.queryForObject("SELECT verification_revision FROM user_account WHERE id=2", Long.class))
                .isEqualTo(1);
    }
}
