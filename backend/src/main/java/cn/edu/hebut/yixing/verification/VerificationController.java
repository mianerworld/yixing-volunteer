package cn.edu.hebut.yixing.verification;

import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.security.CurrentUserProvider;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class VerificationController {
    private final VerificationService service;
    private final CurrentUserProvider users;

    public VerificationController(VerificationService service, CurrentUserProvider users) {
        this.service = service;
        this.users = users;
    }

    @GetMapping("/api/users/me/verification")
    public ApiResponse<VerificationStore.Details> mine(HttpServletRequest request) {
        return ApiResponse.success(service.mine(users.requireCurrentUser()), RequestIdFilter.requestId(request));
    }

    @PostMapping("/api/users/me/verification")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<VerificationStore.Details> submit(@Valid @RequestBody VerificationService.Input input,
            HttpServletRequest request) {
        return ApiResponse.success(service.submit(users.requireCurrentUser(), input),
                RequestIdFilter.requestId(request));
    }

    @GetMapping("/api/admin/verifications")
    public ApiResponse<VerificationService.Page> list(@RequestParam(defaultValue = "PENDING") String status,
            @RequestParam(required = false) String role, @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize, HttpServletRequest request) {
        return ApiResponse.success(service.page(users.requireCurrentUser(), status, role, page, pageSize),
                RequestIdFilter.requestId(request));
    }

    @GetMapping("/api/admin/users/{id}/verification")
    public ApiResponse<VerificationStore.Details> review(@PathVariable @Min(1) long id, HttpServletRequest request) {
        return ApiResponse.success(service.review(users.requireCurrentUser(), id), RequestIdFilter.requestId(request));
    }

    @PatchMapping("/api/admin/users/{id}/verification")
    public ApiResponse<VerificationStore.Details> decide(@PathVariable @Min(1) long id,
            @Valid @RequestBody VerificationService.Decision input, HttpServletRequest request) {
        return ApiResponse.success(service.decide(users.requireCurrentUser(), id, input),
                RequestIdFilter.requestId(request));
    }
}
