package cn.yixing.deployment;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.List;
import java.util.Map;
import java.util.Properties;

import cn.edu.hebut.yixing.auth.AuthConfiguration;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/** One-time initialization for the fictitious, still-unset accounts from 02_demo.sql. */
final class DemoPasswords {
    private DemoPasswords() { }

    static void initialize(String configuration) {
        String stage = "configuration";
        try {
            Properties settings = new Properties();
            try (var input = Files.newInputStream(Path.of(configuration))) {
                settings.load(input);
            }
            // Credentials arrive through a private pipe, never through command-line arguments.
            Map<String, String> passwords = new ObjectMapper().readValue(
                    System.in, new TypeReference<Map<String, String>>() { });
            stage = "password validation";
            for (String role : List.of("ADMIN", "VOLUNTEER", "ORGANIZATION")) {
                String password = passwords.get(role);
                if (password == null || password.length() < 8 || password.length() > 128) {
                    throw new IllegalArgumentException("Invalid initial password length");
                }
            }
            var encoder = new AuthConfiguration().passwordEncoder();
            stage = "database connection";
            Class.forName("com.mysql.cj.jdbc.Driver");
            try (var connection = DriverManager.getConnection(settings.getProperty("spring.datasource.url"),
                    settings.getProperty("spring.datasource.username"),
                    settings.getProperty("spring.datasource.password"))) {
                connection.setAutoCommit(false);
                stage = "demo account update";
                try {
                    List<String> names = List.of("admin_demo", "vol_a", "vol_b", "vol_c", "org_a", "org_b");
                    int initialized = 0;
                    try (var select = connection.prepareStatement(
                            "SELECT id,username,role,password_hash FROM user_account FOR UPDATE");
                            var rows = select.executeQuery()) {
                        while (rows.next()) {
                            String name = rows.getString("username");
                            String role = rows.getString("role");
                            if (!names.contains(name) || !"!".equals(rows.getString("password_hash"))
                                    || !passwords.containsKey(role)) {
                                throw new IllegalStateException("Only an untouched demo database can be initialized");
                            }
                            try (var update = connection.prepareStatement(
                                    "UPDATE user_account SET password_hash=? WHERE id=? AND password_hash='!'")) {
                                update.setString(1, encoder.encode(passwords.get(role)));
                                update.setLong(2, rows.getLong("id"));
                                initialized += update.executeUpdate();
                            }
                        }
                    }
                    if (initialized != 6) {
                        throw new IllegalStateException("Exactly six unset demo accounts are required");
                    }
                    connection.commit();
                    System.out.println("Initialized six fictitious demo accounts; no credentials were printed");
                } catch (Exception exception) {
                    connection.rollback();
                    throw exception;
                }
            }
        } catch (Exception exception) {
            // JDBC messages may include deployment information; do not expose them in shared logs.
            System.err.println("Demo password initialization failed; existing accounts were not reset");
            System.err.println("Stage=" + stage + ", type=" + exception.getClass().getSimpleName());
            System.exit(1);
        }
    }
}
