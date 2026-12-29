package cn.edu.hebut.yixing.system;

import javax.sql.DataSource;

import cn.edu.hebut.yixing.system.mapper.SystemProbeMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("mysql")
@EnabledIfEnvironmentVariable(named = "RUN_MYSQL_TESTS", matches = "true")
class MysqlIntegrationTest {
    @Autowired
    private SystemProbeMapper mapper;

    @Autowired
    private DataSource dataSource;

    @Test
    void readsTheRealMysqlDatabaseWithoutBusinessTables() {
        assertThat(mapper.readProbe()).isEqualTo(1);
    }

    @Test
    void establishesBeijingSessionTimeWithoutImportedTimezoneTables() throws Exception {
        try (var connection = dataSource.getConnection(); var statement = connection.createStatement();
                var result = statement.executeQuery("SELECT @@session.time_zone, @@character_set_client")) {
            assertThat(result.next()).isTrue();
            assertThat(result.getString(1)).isEqualTo("+08:00");
            assertThat(result.getString(2)).isEqualTo("utf8mb4");
        }
    }
}
