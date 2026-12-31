package cn.yixing.participation.controller;

import cn.yixing.participation.service.Problem;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.core.annotation.Order;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

public record Api(String code, String message, Object data, String requestId) {
    public static Api ok(Object data) {
        return new Api("OK", "成功", data, UUID.randomUUID().toString());
    }

    public static Api error(Problem error) {
        return new Api(error.code, error.getMessage(), error.data, UUID.randomUUID().toString());
    }

    @RestControllerAdvice(basePackages = "cn.yixing.participation")
    @Order(0)
    static class Errors {
        private static final Logger LOG = LoggerFactory.getLogger(Errors.class);

        @ExceptionHandler
        ResponseEntity<Api> fail(Problem error) {
            return ResponseEntity.status(error.status).body(Api.error(error));
        }

        @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
                org.springframework.web.bind.MissingServletRequestParameterException.class,
                org.springframework.web.multipart.support.MissingServletRequestPartException.class})
        ResponseEntity<Api> badInput() {
            return fail(Problem.invalid());
        }

        @ExceptionHandler(NoResourceFoundException.class)
        ResponseEntity<Api> missing() {
            return fail(Problem.missing());
        }

        @ExceptionHandler(MaxUploadSizeExceededException.class)
        ResponseEntity<Api> tooLarge() {
            return fail(new Problem(413, "IMAGE_TOO_LARGE", "图片不能超过 5 MiB"));
        }

        @ExceptionHandler
        ResponseEntity<Api> unexpected(Exception error) {
            Api result = Api.error(new Problem(500, "INTERNAL", "服务暂时不可用"));
            LOG.error("requestId={} failure={}", result.requestId(), error.getClass().getName());
            return ResponseEntity.internalServerError().body(result);
        }
    }
}
