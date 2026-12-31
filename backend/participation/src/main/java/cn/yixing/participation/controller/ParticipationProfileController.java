package cn.yixing.participation.controller;

import cn.yixing.participation.service.ParticipationService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Standalone business development endpoint; the distribution uses the account endpoint. */
@RestController
public class ParticipationProfileController {
    private final ParticipationService service;

    public ParticipationProfileController(ParticipationService service) {
        this.service = service;
    }

    @GetMapping("/api/users/me")
    public Api me(@AuthenticationPrincipal Jwt jwt) {
        return Api.ok(ParticipationController.profile(
                service.require(ParticipationController.identity(jwt), null, false)));
    }
}
