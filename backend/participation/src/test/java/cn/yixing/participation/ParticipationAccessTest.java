package cn.yixing.participation;

import cn.yixing.participation.controller.ParticipationController;
import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.mapper.ParticipationQuery;
import cn.yixing.participation.mapper.ParticipationQuery.Filter;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.security.oauth2.jwt.Jwt;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ParticipationAccessTest {
    final ParticipationService service = mock(ParticipationService.class);
    final ParticipationQuery query = mock(ParticipationQuery.class);
    final ParticipationController controller = new ParticipationController(service, query);

    private Jwt session(long id, String role) {
        boolean organization = role.equals("ORGANIZATION");
        when(service.require(new Identity(id, 3), role, organization))
                .thenReturn(new Account(id, "test", "甲", role, "ACTIVE", "APPROVED", 3));
        return Jwt.withTokenValue("fixture").header("alg", "HS256").subject(Long.toString(id))
                .claim("ver", 3).expiresAt(Instant.now().plusSeconds(60)).build();
    }

    @Test
    void sameRegistrationNumberIsScopedToTheSignedInVolunteer() {
        var owner = session(11, "VOLUNTEER");
        var other = session(12, "VOLUNTEER");
        var mine = new Filter(11L, null, null, null, null, 0, 1, 501L, null);
        var theirs = new Filter(12L, null, null, null, null, 0, 1, 501L, null);
        var record = Map.<String, Object>of("id", 501L, "status", "PENDING");
        when(query.rows(mine)).thenReturn(List.of(record));
        when(query.rows(theirs)).thenReturn(List.of());
        assertEquals(record, controller.detail(owner, 501).data());
        assertEquals(404, assertThrows(Problem.class, () -> controller.detail(other, 501)).status);
        verify(query).rows(theirs);
    }

    @Test
    void anotherOrganizationCannotReadRowsOrCounts() {
        var other = session(22, "ORGANIZATION");
        when(query.owner(101)).thenReturn(21L);
        assertEquals(403, assertThrows(Problem.class,
                () -> controller.list(other, 101L, null, null, 1, 20)).status);
        verify(query).owner(101);
        verifyNoMoreInteractions(query);
    }

    @ParameterizedTest
    @CsvSource({"0,20", "1,0", "1,101"})
    void rejectsInvalidPagesBeforeQuerying(int page, int size) {
        var user = session(11, "VOLUNTEER");
        assertEquals(400, assertThrows(Problem.class,
                () -> controller.list(user, null, null, null, page, size)).status);
        verifyNoInteractions(query);
    }

    @Test
    void pageSizeLimitKeepsOnlyTheCurrentUserAndIgnoresRosterKeyword() {
        var user = session(11, "VOLUNTEER");
        controller.list(user, null, null, "乙", 2, 100);
        var filter = new Filter(11L, null, null, null, null, 100, 100, null, null);
        verify(query).rows(filter);
        verify(query).count(filter);
    }
}
