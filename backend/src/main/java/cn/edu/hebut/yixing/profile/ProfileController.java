package cn.edu.hebut.yixing.profile;

import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.security.CurrentUserProvider;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ProfileController {
    private final ProfileService service;
    private final CurrentUserProvider users;

    public ProfileController(ProfileService service, CurrentUserProvider users) {
        this.service = service;
        this.users = users;
    }

    @GetMapping("/api/users/me/profile")
    public ApiResponse<ProfileStore.View> mine(HttpServletRequest request) {
        return ApiResponse.success(service.mine(users.requireCurrentUser()), RequestIdFilter.requestId(request));
    }

    @PatchMapping("/api/users/me")
    public ApiResponse<ProfileStore.View> update(@RequestBody Map<String, JsonNode> input,
            HttpServletRequest request) {
        return ApiResponse.success(service.update(users.requireCurrentUser(), input),
                RequestIdFilter.requestId(request));
    }
}
