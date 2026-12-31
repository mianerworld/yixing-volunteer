package cn.yixing.participation;

import cn.yixing.participation.controller.ParticipationController;
import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.mapper.ParticipationQuery;
import cn.yixing.participation.mapper.ParticipationQuery.Filter;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import java.time.Instant;
import java.time.LocalDateTime;
import org.apache.ibatis.builder.xml.XMLMapperBuilder;
import org.apache.ibatis.session.Configuration;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.oauth2.jwt.Jwt;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ParticipationSnapshotTest {
    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void statusPageAndCountUseOneDatabaseInstant(boolean mine) throws Exception {
        long user = mine ? 11 : 21;
        String role = mine ? "VOLUNTEER" : "ORGANIZATION";
        var service = mock(ParticipationService.class);
        var query = mock(ParticipationQuery.class);
        var beforeEnd = LocalDateTime.parse("2026-12-01T10:59:59.999999");
        when(query.serverTime()).thenReturn(beforeEnd, beforeEnd.plusNanos(1000));
        when(query.owner(101)).thenReturn(21L);
        when(service.require(new Identity(user, 0), role, !mine))
                .thenReturn(new Account(user, "test", "甲", role, "ACTIVE", "APPROVED", 0));
        var jwt = Jwt.withTokenValue("fixture").header("alg", "HS256").subject(Long.toString(user))
                .claim("tokenVersion", 0).claim("ver", 0).expiresAt(Instant.now().plusSeconds(60)).build();
        Long activity = mine ? null : 101L;
        new ParticipationController(service, query).list(jwt, activity, "ONGOING", null, 1, 20);
        var filter = new Filter(mine ? user : null, activity, mine ? null : user, "ONGOING", null,
                0, 20, null, beforeEnd);
        verify(query).serverTime();
        verify(query).rows(filter);
        verify(query).count(filter);

        var config = new Configuration();
        String xml = "mapper/ParticipationQuery.xml";
        try (var stream = getClass().getClassLoader().getResourceAsStream(xml)) {
            new XMLMapperBuilder(stream, config, xml, config.getSqlFragments()).parse();
        }
        for (String method : new String[]{"rows", "count"}) {
            var sql = config.getMappedStatement(ParticipationQuery.class.getName() + "." + method)
                    .getBoundSql(filter);
            assertFalse(sql.getSql().contains("NOW("));
            assertEquals(method.equals("rows") ? 4 : 2, sql.getParameterMappings().stream()
                    .filter(p -> p.getProperty().equals("asOf")).count());
        }
    }
}
