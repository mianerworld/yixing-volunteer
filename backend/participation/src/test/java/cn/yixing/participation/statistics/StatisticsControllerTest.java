package cn.yixing.participation.statistics;

import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cn.yixing.participation.service.ParticipationService.Identity;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class StatisticsControllerTest {
    private static final String TIMELINE = "/api/users/me/timeline";
    private static final Identity VOLUNTEER = new Identity(11, 0);
    private final StatisticsService statistics = mock(StatisticsService.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        Jwt jwt = Jwt.withTokenValue("test-token").header("alg", "HS256").subject("11")
                .claim("tokenVersion", 0).expiresAt(Instant.now().plusSeconds(60)).build();
        SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
        mvc = MockMvcBuilders.standaloneSetup(new StatisticsController(statistics))
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .build();
        when(statistics.timeline(eq(VOLUNTEER), anyInt(), anyInt())).thenAnswer(call ->
                new StatisticsService.Timeline(0, 0, new StatisticsService.Page<>(
                        List.of(), call.getArgument(1), call.getArgument(2), 0)));
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void timelineDefaultsToTwentyRecords() throws Exception {
        mvc.perform(get(TIMELINE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.records.page").value(1))
                .andExpect(jsonPath("$.data.records.pageSize").value(20));
        verify(statistics).timeline(VOLUNTEER, 1, 20);
    }

    @Test
    void timelineKeepsExplicitPageSizeForExistingClient() throws Exception {
        mvc.perform(get(TIMELINE).param("pageSize", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.records.pageSize").value(10));
        verify(statistics).timeline(VOLUNTEER, 1, 10);
    }
}
