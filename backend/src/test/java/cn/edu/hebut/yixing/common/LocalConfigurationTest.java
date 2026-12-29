package cn.edu.hebut.yixing.common;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.env.SystemEnvironmentPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

class LocalConfigurationTest {
    @TempDir
    private Path directory;

    @Test
    void copiedExampleKeepsEnvironmentBasedDatabaseSelectionAndUrlOverride() throws Exception {
        Path local = directory.resolve("application-local.yml");
        Files.copy(Path.of("application-local.example.yml"), local);
        Map<String, Object> variables = new HashMap<>(Map.of(
                "DB_HOST", "member-c-db", "DB_PORT", "3307", "DB_NAME", "member_c",
                "DB_USERNAME", "member_c_app", "DB_PASSWORD", "test-only-placeholder"));
        assertConfiguration(local, variables, "jdbc:mysql://member-c-db:3307/member_c"
                + "?connectionTimeZone=%2B08:00&forceConnectionTimeZoneToSession=true&sslMode=REQUIRED");
        variables.put("DB_URL", "jdbc:mysql://complete-url:3308/selected_database?sslMode=REQUIRED");
        assertConfiguration(local, variables, variables.get("DB_URL").toString());
    }

    private void assertConfiguration(Path local, Map<String, Object> variables, String expectedUrl) {
        new ApplicationContextRunner()
                .withPropertyValues("spring.config.location=classpath:/application.yml",
                        "spring.config.import=" + local.toUri())
                .withInitializer(context -> context.getEnvironment().getPropertySources()
                        .addFirst(new SystemEnvironmentPropertySource("local-test-env", variables)))
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    assertThat(context.getEnvironment().getProperty("spring.datasource.url")).isEqualTo(expectedUrl);
                    assertThat(context.getEnvironment().getProperty("spring.datasource.username"))
                            .isEqualTo("member_c_app");
                    assertThat(context.getEnvironment().getProperty("spring.datasource.password"))
                            .isEqualTo("test-only-placeholder");
                });
    }
}
