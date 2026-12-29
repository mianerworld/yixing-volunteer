package cn.edu.hebut.yixing.system.controller;

import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.system.service.SystemStatusService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/system")
public class SystemController {
    private final SystemStatusService service;

    public SystemController(SystemStatusService service) {
        this.service = service;
    }

    @GetMapping("/health")
    public ApiResponse<HealthStatus> health(HttpServletRequest request) {
        return ApiResponse.success(new HealthStatus("UP", "yixing-volunteer-backend"),
                RequestIdFilter.requestId(request));
    }

    @GetMapping("/database")
    public ApiResponse<SystemStatusService.DatabaseStatus> database(HttpServletRequest request) {
        return ApiResponse.success(service.databaseStatus(), RequestIdFilter.requestId(request));
    }

    @GetMapping("/echo")
    public ApiResponse<Echo> echo(@RequestParam @NotBlank @Size(max = 64) String message,
            HttpServletRequest request) {
        return ApiResponse.success(new Echo(message), RequestIdFilter.requestId(request));
    }

    public record HealthStatus(String status, String service) { }

    public record Echo(String message) { }
}
