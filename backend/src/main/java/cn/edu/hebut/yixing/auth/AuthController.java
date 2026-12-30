package cn.edu.hebut.yixing.auth;

import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.security.CurrentUserProvider;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AuthController {
    private final AuthService service;
    private final CurrentUserProvider currentUser;

    public AuthController(AuthService service, CurrentUserProvider currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @PostMapping("/api/auth/register")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<AuthService.Registration> register(@Valid @RequestBody RegistrationInput input,
            HttpServletRequest request) {
        return ApiResponse.success(service.register(input.username(), input.password(), input.role()),
                RequestIdFilter.requestId(request));
    }

    @PostMapping("/api/auth/login")
    public ApiResponse<AuthService.Login> login(@Valid @RequestBody LoginInput input, HttpServletRequest request) {
        return ApiResponse.success(service.login(input.username(), input.password()),
                RequestIdFilter.requestId(request));
    }

    @GetMapping("/api/users/me")
    public ApiResponse<Account.UserView> current(HttpServletRequest request) {
        return ApiResponse.success(service.current(currentUser.requireCurrentUser().userId()),
                RequestIdFilter.requestId(request));
    }

    public record RegistrationInput(@NotBlank @Pattern(regexp = "[A-Za-z0-9_]{3,32}") String username,
            @NotBlank @Size(min = 12, max = 128) String password,
            @NotBlank @Pattern(regexp = "VOLUNTEER|ORGANIZATION") String role) { }

    public record LoginInput(@NotBlank @Pattern(regexp = "[A-Za-z0-9_]{3,32}") String username,
            @NotBlank @Size(max = 128) String password) { }
}
