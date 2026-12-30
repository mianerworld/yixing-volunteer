package cn.edu.hebut.yixing.users;

import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.security.CurrentUserProvider;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class UserManagementController {
    private final UserManagementService service;
    private final CurrentUserProvider users;

    public UserManagementController(UserManagementService service, CurrentUserProvider users) {
        this.service = service;
        this.users = users;
    }

    @GetMapping("/api/admin/users")
    public ApiResponse<UserManagementService.Page> page(@RequestParam(required = false) String role,
            @RequestParam(required = false) String status, @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize,
            HttpServletRequest request) {
        return ApiResponse.success(service.page(users.requireCurrentUser(), role, status, keyword, page, pageSize),
                RequestIdFilter.requestId(request));
    }

    @PatchMapping("/api/admin/users/{id}")
    public ApiResponse<UserManagementStore.Item> edit(@PathVariable @Min(1) long id,
            @Valid @RequestBody UserManagementService.Edit input, HttpServletRequest request) {
        return ApiResponse.success(service.edit(users.requireCurrentUser(), id, input),
                RequestIdFilter.requestId(request));
    }

    @PutMapping("/api/admin/users/{id}/role")
    public ApiResponse<UserManagementStore.Item> role(@PathVariable @Min(1) long id,
            @Valid @RequestBody UserManagementService.RoleChange input, HttpServletRequest request) {
        return ApiResponse.success(service.role(users.requireCurrentUser(), id, input),
                RequestIdFilter.requestId(request));
    }
}
