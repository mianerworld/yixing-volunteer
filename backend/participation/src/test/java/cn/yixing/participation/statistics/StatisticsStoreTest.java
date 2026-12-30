package cn.yixing.participation.statistics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.ResultSet;
import java.time.LocalDateTime;
import java.util.List;
import java.util.TimeZone;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

class StatisticsStoreTest {
    @Test
    @SuppressWarnings("unchecked")
    void mapsBeijingDatetimeWithoutJvmTimezoneConversion() throws Exception {
        TimeZone previous = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        try {
            JdbcTemplate jdbc = mock(JdbcTemplate.class);
            ResultSet rs = mock(ResultSet.class);
            LocalDateTime midnight = LocalDateTime.parse("2027-03-01T00:00:00");
            when(rs.getObject(8, LocalDateTime.class)).thenReturn(midnight);
            when(jdbc.query(anyString(), any(RowMapper.class), isNull(), isNull(), isNull(), isNull()))
                    .thenAnswer(call -> List.of(((RowMapper<StatisticsStore.ServiceRow>) call.getArgument(1))
                            .mapRow(rs, 0)));
            var rows = new StatisticsStore(jdbc).rows(null, null);
            assertThat(rows.get(0).endTime()).isEqualTo(midnight);
        } finally {
            TimeZone.setDefault(previous);
        }
    }
}
