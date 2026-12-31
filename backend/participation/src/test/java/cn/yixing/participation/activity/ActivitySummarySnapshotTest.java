package cn.yixing.participation.activity;

import java.sql.ResultSet;
import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

class ActivitySummarySnapshotTest {
    @Test
    void textAndTimestampComeFromTheSameResultRowAndSingleQuery() throws Exception {
        var jdbc = mock(JdbcTemplate.class);
        var row = mock(ResultSet.class);
        var updated = LocalDateTime.of(2030, 1, 1, 12, 0, 30, 123456000);
        when(row.getString(1)).thenReturn("<p>同一版本成果</p>");
        when(row.getObject(2, LocalDateTime.class)).thenReturn(updated);
        String sql = "SELECT summary_html,summary_updated_at FROM activity WHERE id=?";
        when(jdbc.queryForObject(eq(sql), org.mockito.ArgumentMatchers
                .<RowMapper<ActivityStore.SummarySnapshot>>any(), eq(101L))).thenAnswer(call -> {
                    RowMapper<ActivityStore.SummarySnapshot> mapper = call.getArgument(1);
                    return mapper.mapRow(row, 0);
                });
        var result = new ActivityStore(jdbc).summarySnapshot(101);
        assertEquals("<p>同一版本成果</p>", result.html());
        assertEquals(updated, result.updatedAt());
        verify(jdbc).queryForObject(eq(sql), org.mockito.ArgumentMatchers
                .<RowMapper<ActivityStore.SummarySnapshot>>any(), eq(101L));
        verifyNoMoreInteractions(jdbc);
    }
}
