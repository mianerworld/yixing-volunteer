package cn.yixing.participation.statistics;

import cn.yixing.participation.controller.Api;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import java.time.LocalDate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class StatisticsController {
    private final StatisticsService statistics;

    public StatisticsController(StatisticsService statistics) {
        this.statistics = statistics;
    }

    private static Identity identity(Jwt jwt) {
        try {
            if (jwt == null || jwt.getExpiresAt() == null) throw Problem.unauthorized();
            return new Identity(Long.parseLong(jwt.getSubject()),
                    Long.parseLong(String.valueOf(jwt.getClaims().get("tokenVersion"))));
        } catch (NumberFormatException error) {
            throw Problem.unauthorized();
        }
    }

    @GetMapping("/users/me/timeline")
    public Api timeline(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "1") int page,
                        @RequestParam(defaultValue = "10") int pageSize) {
        return Api.ok(statistics.timeline(identity(jwt), page, pageSize));
    }

    @GetMapping("/rankings")
    public Api ranking(@RequestParam(defaultValue = "ALL") String period,
                       @RequestParam(required = false) String month) {
        return Api.ok(statistics.ranking(period, month));
    }

    @GetMapping("/statistics/dashboard")
    public Api dashboard(@AuthenticationPrincipal Jwt jwt,
                         @RequestParam(required = false) LocalDate startDate,
                         @RequestParam(required = false) LocalDate endDate,
                         @RequestParam(required = false) String category,
                         @RequestParam(required = false) Long activityId,
                         @RequestParam(required = false) Long organizationId,
                         @RequestParam(defaultValue = "1") int page,
                         @RequestParam(defaultValue = "20") int pageSize) {
        return Api.ok(statistics.dashboard(identity(jwt), startDate, endDate, category, activityId,
                organizationId, page, pageSize));
    }
}
