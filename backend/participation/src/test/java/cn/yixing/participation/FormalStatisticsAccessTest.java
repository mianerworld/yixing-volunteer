package cn.yixing.participation;

import cn.yixing.participation.activity.ActivityBrowseService;
import cn.yixing.participation.activity.ActivityController;
import cn.yixing.participation.activity.ActivityService;
import cn.yixing.participation.statistics.StatisticsController;
import cn.yixing.participation.statistics.StatisticsService;
import cn.yixing.participation.service.ParticipationService.Identity;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.time.Instant;
import java.util.List;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {StatisticsController.class, ActivityController.class}, properties = {
    "JWT_SECRET_BASE64=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
})
@Import(SecurityConfig.class)
class FormalStatisticsAccessTest {
    @Autowired private MockMvc mvc;
    @MockitoBean private StatisticsService statistics;
    @MockitoBean private ActivityService activities;
    @MockitoBean private ActivityBrowseService browse;

    @Test
    void anonymousAccessIsLimitedToPublishedActivitiesAndRankings() throws Exception {
        mvc.perform(get("/api/activities")).andExpect(status().isOk());
        mvc.perform(get("/api/activities/103")).andExpect(status().isOk());
        mvc.perform(get("/api/rankings")).andExpect(status().isOk());

        mvc.perform(post("/api/activities")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/activities/103/review-applications")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/activities/103/registrations")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/organization/activities")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/activity-review-applications")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/users/me/timeline")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/statistics/dashboard")).andExpect(status().isUnauthorized());
        verifyNoInteractions(activities);
    }

    private static String token(long subject, long version, String audience, byte[] key) {
        var encoder = new NimbusJwtEncoder(new ImmutableSecret<>(new SecretKeySpec(key, "HmacSHA256")));
        var now = Instant.now();
        var claims = JwtClaimsSet.builder().issuer("yixing").audience(List.of(audience))
                .subject(Long.toString(subject)).issuedAt(now.minusSeconds(1)).expiresAt(now.plusSeconds(60))
                .claim("ver", version).build();
        return "Bearer " + encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }

    @Test
    void formalVersionReachesBothProtectedStatisticsEndpoints() throws Exception {
        when(statistics.timeline(new Identity(11, 3), 1, 20)).thenReturn(
                new StatisticsService.Timeline(120, 1, new StatisticsService.Page<>(List.of(), 1, 20, 1)));
        when(statistics.dashboard(new Identity(21, 4), null, null, null, null, null, 1, 20))
                .thenReturn(new StatisticsService.Dashboard(210, 2, 2, 1, List.of(), List.of(),
                        new StatisticsService.Page<>(List.of(), 1, 20, 1)));

        mvc.perform(get("/api/users/me/timeline").header("Authorization", token(11, 3, "yixing-web", new byte[32])))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalMinutes").value(120));
        mvc.perform(get("/api/statistics/dashboard").header("Authorization", token(21, 4, "yixing-web", new byte[32])))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalMinutes").value(210));
    }

    @Test
    void rejectsUnverifiedSignatureAndWrongAudienceBeforeStatistics() throws Exception {
        var otherKey = new byte[32];
        otherKey[0] = 1;
        mvc.perform(get("/api/users/me/timeline").header("Authorization", token(11, 3, "yixing-web", otherKey)))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/statistics/dashboard").header("Authorization", token(21, 4, "other", new byte[32])))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(statistics);
    }
}
