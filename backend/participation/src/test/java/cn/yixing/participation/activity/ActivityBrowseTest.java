package cn.yixing.participation.activity;

import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ActivityBrowseTest {
    private final ActivityBrowseStore db = mock(ActivityBrowseStore.class);
    private final ParticipationService users = mock(ParticipationService.class);
    private final ActivityBrowseService service = new ActivityBrowseService(db, users);
    private final LocalDateTime start = LocalDateTime.of(2030, 1, 10, 9, 0);

    private ActivityBrowseStore.Row row(LocalDateTime now, int registered, String mine) {
        return new ActivityBrowseStore.Row(101, 1001, "净滩", "环保", "公园", "青协", 50, registered,
                start, start.plusHours(2), start.minusHours(1), now,
                "<p>正文</p><script>alert(1)</script>", "<p>成果</p><img src='x'>", mine, start.plusHours(3));
    }

    @Test
    void stateTransitionsUseServerTimeAndBoundaryPriority() {
        assertEquals("OPEN", ActivityBrowseService.card(row(start.minusHours(2), 49, null)).availability());
        assertEquals("FULL", ActivityBrowseService.card(row(start.minusHours(2), 50, null)).availability());
        assertEquals("CLOSED", ActivityBrowseService.card(row(start.minusHours(1), 50, null)).availability());
        assertEquals("ONGOING", ActivityBrowseService.card(row(start, 50, null)).availability());
        assertEquals("ENDED", ActivityBrowseService.card(row(start.plusHours(2), 50, null)).availability());
        assertEquals("REGISTERED", ActivityBrowseService.card(row(start.minusHours(2), 50, "REGISTERED"))
                .myRegistrationStatus());
    }

    @Test
    void filtersUseInclusiveBeijingStartDatesAndPageOffset() {
        var expected = new ActivityBrowseStore.Filter("净滩", "环保", start.toLocalDate().atStartOfDay(),
                start.toLocalDate().plusDays(1).atStartOfDay());
        when(db.count(expected)).thenReturn(11L);
        when(db.rows(expected, null, null, 10, 10)).thenReturn(List.of(row(start.minusHours(2), 3, null)));
        var result = service.list(null, " 净滩 ", " 环保 ", start.toLocalDate(), start.toLocalDate(), 2, 10);
        assertEquals(11, result.total());
        assertEquals(1, result.items().size());
        assertEquals(47, result.items().get(0).remainingCapacity());
        verify(db).rows(expected, null, null, 10, 10);
    }

    @Test
    void invalidFiltersRejectBeforeQuery() {
        assertEquals(400, assertThrows(Problem.class, () -> service.list(null, null, null, null, null, 0, 10)).status);
        assertEquals(400, assertThrows(Problem.class, () -> service.list(null, null, null,
                LocalDate.of(2030, 1, 2), LocalDate.of(2030, 1, 1), 1, 10)).status);
        assertEquals(400, assertThrows(Problem.class, () -> service.list(null, "x".repeat(101), null,
                null, null, 1, 10)).status);
        assertEquals(400, assertThrows(Problem.class, () -> service.detail(null, -1)).status);
    }

    @Test
    void detailFlattensCardFieldsAndCleansStoredHtml() throws Exception {
        var identity = new Identity(11, 0);
        when(users.require(identity, null, false)).thenReturn(new Account(11, "a", "甲", "VOLUNTEER",
                "ACTIVE", "APPROVED", 0));
        when(db.rows(any(), eq(101L), eq(11L), eq(1), eq(0L)))
                .thenReturn(List.of(row(start.minusHours(2), 3, "REGISTERED")));
        var result = service.detail(identity, 101);
        assertEquals("<p>正文</p>", result.descriptionHtml());
        assertEquals("<p>成果</p>", result.summaryHtml());
        assertEquals(start.plusHours(3).atOffset(java.time.ZoneOffset.ofHours(8)), result.summaryUpdatedAt());
        var json = new ObjectMapper().findAndRegisterModules().valueToTree(result);
        assertEquals(101, json.path("id").asLong());
        assertEquals("REGISTERED", json.path("myRegistrationStatus").asText());
        assertFalse(json.has("activity"));
        when(db.rows(any(), eq(99L), isNull(), eq(1), eq(0L))).thenReturn(List.of());
        assertEquals(404, assertThrows(Problem.class, () -> service.detail(null, 99)).status);
    }
}
