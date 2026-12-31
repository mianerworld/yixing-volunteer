package cn.yixing.deployment;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.Map;
import java.util.Properties;

import com.fasterxml.jackson.databind.ObjectMapper;

/** Read-only probe using exactly the same JDBC configuration as demo initialization. */
final class DatabaseIdentity {
    private DatabaseIdentity() { }

    static void print(String configuration) {
        try {
            Properties settings = new Properties();
            try (var input = Files.newInputStream(Path.of(configuration))) {
                settings.load(input);
            }
            Class.forName("com.mysql.cj.jdbc.Driver");
            try (var connection = DriverManager.getConnection(settings.getProperty("spring.datasource.url"),
                    settings.getProperty("spring.datasource.username"),
                    settings.getProperty("spring.datasource.password"))) {
                connection.setReadOnly(true);
                try (var statement = connection.createStatement();
                        var rows = statement.executeQuery("SELECT @@GLOBAL.server_uuid, DATABASE()")) {
                    if (!rows.next() || rows.getString(1) == null || rows.getString(2) == null) {
                        throw new IllegalStateException("Database identity unavailable");
                    }
                    System.out.println(new ObjectMapper().writeValueAsString(
                            Map.of("serverUuid", rows.getString(1), "database", rows.getString(2))));
                }
            }
        } catch (Exception exception) {
            System.err.println("Read-only database identity probe failed; no credentials printed");
            System.exit(1);
        }
    }
}
