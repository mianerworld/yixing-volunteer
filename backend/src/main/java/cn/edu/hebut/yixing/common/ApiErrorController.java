package cn.edu.hebut.yixing.common;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.web.servlet.error.ErrorController;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ApiErrorController implements ErrorController {
    @RequestMapping("/error")
    public ResponseEntity<ApiResponse<Void>> error(HttpServletRequest request) {
        Object status = request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        ApiError error = ApiError.INTERNAL_ERROR;
        if (status instanceof Integer code) {
            for (ApiError candidate : ApiError.values()) {
                if (candidate.status().value() == code) {
                    error = candidate;
                    break;
                }
            }
        }
        return ResponseEntity.status(error.status())
                .body(ApiResponse.failure(error, RequestIdFilter.requestId(request)));
    }
}
