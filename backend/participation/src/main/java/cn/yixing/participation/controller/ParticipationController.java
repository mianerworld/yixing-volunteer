package cn.yixing.participation.controller;

import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.mapper.ParticipationQuery;
import cn.yixing.participation.mapper.ParticipationQuery.Filter;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Confirmation;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import java.util.Map;
import java.util.Set;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class ParticipationController {
    private final ParticipationService service;
    private final ParticipationQuery query;

    public ParticipationController(ParticipationService service, ParticipationQuery query) {
        this.service = service;
        this.query = query;
    }

    private Identity identity(Jwt jwt) {
        try {
            if (jwt == null || jwt.getExpiresAt() == null) {
                throw Problem.unauthorized();
            }
            return new Identity(Long.parseLong(jwt.getSubject()),
                    Long.parseLong(String.valueOf(jwt.getClaims().get("tokenVersion"))));
        } catch (NumberFormatException error) {
            throw Problem.unauthorized();
        }
    }

    static Object profile(Account user) {
        return Map.of("id", user.id(), "username", user.username(), "displayName", user.displayName(),
                "role", user.role(), "status", user.status(), "verificationStatus", user.verificationStatus());
    }

    @GetMapping("/users/me")
    public Api me(@AuthenticationPrincipal Jwt jwt) {
        return Api.ok(profile(service.require(identity(jwt), null, false)));
    }

    @PostMapping("/activities/{id}/registrations")
    public ResponseEntity<Api> register(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return ResponseEntity.status(201).body(Api.ok(service.register(identity(jwt), id)));
    }

    @PostMapping("/registrations/{id}/confirmation")
    public ResponseEntity<Api> confirm(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                                       @RequestBody Confirmation input) {
        var result = service.confirm(identity(jwt), id, input);
        return ResponseEntity.status(result.serviceRecordId() == null ? 200 : 201).body(Api.ok(result));
    }

    @GetMapping("/participation/activities")
    public Api choices(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "0") long after) {
        Account user = service.require(identity(jwt), null, false);
        if ("VOLUNTEER".equals(user.role())) {
            return Api.ok(query.choices(user.id(), null, after));
        }
        if (!"ORGANIZATION".equals(user.role()) || !"APPROVED".equals(user.verificationStatus())) {
            throw Problem.forbidden();
        }
        return Api.ok(query.choices(user.id(), user.id(), after));
    }

    @GetMapping("/users/me/registrations/{id}")
    public Api detail(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        Account user = service.require(identity(jwt), "VOLUNTEER", false);
        var rows = query.rows(new Filter(user.id(), null, null, null, null, 0, 1, id, null));
        if (rows.isEmpty()) {
            throw Problem.missing();
        }
        return Api.ok(rows.get(0));
    }

    @Transactional
    @GetMapping({"/users/me/registrations", "/activities/{activity}/registrations"})
    public Api list(@AuthenticationPrincipal Jwt jwt, @PathVariable(required = false) Long activity,
                    @RequestParam(required = false) String status, @RequestParam(required = false) String keyword,
                    @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        if (page < 1 || pageSize < 1 || pageSize > 100 || (keyword != null && keyword.length() > 100)
                || (status != null && !Set.of("UPCOMING", "ONGOING", "PENDING", "CONFIRMED", "ABSENT").contains(status))) {
            throw Problem.invalid();
        }
        boolean mine = activity == null;
        Account user = service.require(identity(jwt), mine ? "VOLUNTEER" : "ORGANIZATION", !mine);
        if (!mine && !Long.valueOf(user.id()).equals(query.owner(activity))) {
            throw Problem.forbidden();
        }
        // Only a status filter makes the total time-dependent.
        var asOf = status == null ? null : query.serverTime();
        Filter filter = new Filter(mine ? user.id() : null, activity, mine ? null : user.id(), status,
                mine ? null : keyword, (page - 1L) * pageSize, pageSize, null, asOf);
        return Api.ok(Map.of("items", query.rows(filter), "total", query.count(filter),
                "page", page, "pageSize", pageSize));
    }
}
