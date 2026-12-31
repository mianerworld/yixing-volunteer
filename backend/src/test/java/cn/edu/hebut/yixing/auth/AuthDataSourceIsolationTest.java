package cn.edu.hebut.yixing.auth;

import java.sql.DriverManager;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestContextManager;

import static org.assertj.core.api.Assertions.assertThat;

class AuthDataSourceIsolationTest {
    private static final String EXTERNAL_URL = "jdbc:h2:mem:external_" + UUID.randomUUID();

    @Test
    void externalDatasourceOverrideCannotDeleteOrUpdateExistingAccounts() throws Exception {
        // Keep a separate, disposable database alive while running the actual auth test fixture.
        try (var external = DriverManager.getConnection(EXTERNAL_URL, "sa", "");
                var statement = external.createStatement()) {
            statement.execute("CREATE TABLE user_account (username VARCHAR(32),status VARCHAR(20))");
            statement.execute("INSERT INTO user_account VALUES ('keep_external','ACTIVE')");
            var fixture = new ExternalConfiguration();
            var manager = new TestContextManager(ExternalConfiguration.class);
            try {
                manager.prepareTestInstance(fixture);
                fixture.schema();
                fixture.rejectsDuplicateAdminAndInvalidInputWithoutCreatingExtraAccounts();
                fixture.schema();
                fixture.disabledRestoredAndChangedRoleInvalidateOldSessionWithoutChangingVerification();
                try (var rows = statement.executeQuery("SELECT username,status FROM user_account")) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getString(1)).isEqualTo("keep_external");
                    assertThat(rows.getString(2)).isEqualTo("ACTIVE");
                    assertThat(rows.next()).isFalse();
                }
            } finally {
                manager.afterTestClass();
            }
        }
    }

    // Use the real test class annotations, initialization and destructive scenarios.
    static class ExternalConfiguration extends AuthIntegrationTest {
        @DynamicPropertySource
        static void externalDatasource(DynamicPropertyRegistry properties) {
            properties.add("spring.datasource.url", () -> EXTERNAL_URL);
            properties.add("spring.datasource.username", () -> "sa");
            properties.add("spring.datasource.password", () -> "");
            properties.add("spring.datasource.driver-class-name", () -> "org.h2.Driver");
        }
    }
}
