package cn.yixing.participation.activity;

import cn.yixing.participation.controller.Api;
import cn.yixing.participation.controller.ParticipationController;
import cn.yixing.participation.service.Problem;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class ActivityController {
    private final ActivityService service;
    private final ObjectMapper json;
    private final ActivityBrowseService browse;

    public ActivityController(ActivityService service, ObjectMapper json, ActivityBrowseService browse) {
        this.service = service;
        this.json = json;
        this.browse = browse;
    }

    private static long valid(long id) {
        if (id < 1) {
            throw Problem.invalid();
        }
        return id;
    }

    private <T> T decode(JsonNode body, Class<T> type) {
        if (body == null || !body.isObject()) {
            throw Problem.invalid();
        }
        try {
            return json.treeToValue(body, type);
        } catch (Exception error) {
            throw Problem.invalid();
        }
    }

    @PostMapping("/activities")
    public ResponseEntity<Api> create(@AuthenticationPrincipal Jwt jwt,
                                      @RequestBody ActivityService.Input input) {
        return ResponseEntity.status(201).body(Api.ok(service.create(ParticipationController.identity(jwt), input)));
    }

    @PostMapping("/activities/{id}/drafts")
    public ResponseEntity<Api> draft(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                                     @RequestBody JsonNode body) {
        var input = decode(body, ActivityService.DraftSource.class);
        return ResponseEntity.status(201).body(Api.ok(service.newDraft(ParticipationController.identity(jwt),
                valid(id), input, body.has("baseVersionId"))));
    }

    @PatchMapping("/activities/{id}")
    public Api patch(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                     @RequestBody JsonNode body) {
        var input = decode(body, ActivityService.Patch.class);
        return Api.ok(service.patch(ParticipationController.identity(jwt), valid(id), input,
                body.has("baseVersionId")));
    }

    @PostMapping("/activities/{id}/review-applications")
    public ResponseEntity<Api> submit(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                                      @RequestBody JsonNode body) {
        var input = decode(body, ActivityService.Submission.class);
        return ResponseEntity.status(201).body(Api.ok(service.submit(ParticipationController.identity(jwt),
                valid(id), input, body.has("baseVersionId"))));
    }

    @PostMapping("/admin/activity-review-applications/{id}/decision")
    public Api decide(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                      @RequestBody JsonNode body) {
        var input = decode(body, ActivityService.Decision.class);
        var result = service.decide(ParticipationController.identity(jwt), valid(id), input,
                body.has("baseVersionId"));
        if (result == null) {
            throw new Problem(409, "EXPIRED", "申请已过期，请刷新");
        }
        return Api.ok(result);
    }

    public record SummaryInput(String contentHtml) {}

    @org.springframework.web.bind.annotation.PutMapping("/activities/{id}/summary")
    public Api summary(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                       @RequestBody SummaryInput input) {
        return Api.ok(service.saveSummary(ParticipationController.identity(jwt), valid(id), input.contentHtml()));
    }

    @GetMapping("/activities/{id}")
    public Api published(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return Api.ok(browse.detail(jwt == null ? null : ParticipationController.identity(jwt), valid(id)));
    }

    @GetMapping("/activities")
    public Api list(@AuthenticationPrincipal Jwt jwt,
                    @RequestParam(required = false) String keyword,
                    @RequestParam(required = false) String category,
                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
                    @RequestParam(defaultValue = "1") int page,
                    @RequestParam(defaultValue = "20") int pageSize) {
        return Api.ok(browse.list(jwt == null ? null : ParticipationController.identity(jwt),
                keyword, category, startDate, endDate, page, pageSize));
    }

    @GetMapping("/organization/activities/{id}")
    public Api organization(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return Api.ok(service.organizationDetail(ParticipationController.identity(jwt), valid(id)));
    }

    @GetMapping("/organization/activities")
    public Api organizationPage(@AuthenticationPrincipal Jwt jwt,
                                @RequestParam(defaultValue = "1") int page,
                                @RequestParam(defaultValue = "20") int pageSize) {
        return Api.ok(service.organizationPage(ParticipationController.identity(jwt), page, pageSize));
    }

    @GetMapping("/admin/activity-review-applications/{id}")
    public Api review(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return Api.ok(service.review(ParticipationController.identity(jwt), valid(id)));
    }

    @GetMapping("/activities/{id}/review-applications")
    public Api history(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                       @RequestParam(defaultValue = "1") int page,
                       @RequestParam(defaultValue = "20") int pageSize) {
        return Api.ok(service.history(ParticipationController.identity(jwt), valid(id), page, pageSize));
    }

    @GetMapping("/admin/activity-review-applications")
    public Api reviews(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) String status,
                       @RequestParam(defaultValue = "1") int page,
                       @RequestParam(defaultValue = "20") int pageSize) {
        return Api.ok(service.reviewPage(ParticipationController.identity(jwt), status, page, pageSize));
    }
}
