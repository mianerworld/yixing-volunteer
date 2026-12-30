package cn.edu.hebut.yixing.common;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger LOG = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ApiResponse<Void>> business(BusinessException exception, HttpServletRequest request) {
        return failure(exception.error(), request);
    }

    @ExceptionHandler({MethodArgumentNotValidException.class, HandlerMethodValidationException.class,
        ConstraintViolationException.class, HttpMessageNotReadableException.class,
        ServletRequestBindingException.class, MethodArgumentTypeMismatchException.class,
        MissingServletRequestPartException.class})
    public ResponseEntity<ApiResponse<Void>> invalid(Exception exception, HttpServletRequest request) {
        return failure(ApiError.BAD_REQUEST, request);
    }

    @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
    public ResponseEntity<ApiResponse<Void>> missing(Exception exception, HttpServletRequest request) {
        return failure(ApiError.NOT_FOUND, request);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiResponse<Void>> method(Exception exception, HttpServletRequest request) {
        return failure(ApiError.METHOD_NOT_ALLOWED, request);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ApiResponse<Void>> media(Exception exception, HttpServletRequest request) {
        return failure(ApiError.UNSUPPORTED_MEDIA_TYPE, request);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiResponse<Void>> size(Exception exception, HttpServletRequest request) {
        return failure(ApiError.FILE_TOO_LARGE, request);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiResponse<Void>> forbidden(Exception exception, HttpServletRequest request) {
        return failure(ApiError.FORBIDDEN, request);
    }

    @ExceptionHandler({DataAccessResourceFailureException.class, TransientDataAccessResourceException.class})
    public ResponseEntity<ApiResponse<Void>> database(Exception exception, HttpServletRequest request) {
        LOG.warn("Database request failed, requestId={}", RequestIdFilter.requestId(request));
        return failure(ApiError.DATABASE_UNAVAILABLE, request);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> unexpected(Exception exception, HttpServletRequest request) {
        // Do not copy exception messages, SQL, credentials or request bodies into public responses/logs
        LOG.error("Unexpected request failure, requestId={}, type={}",
                RequestIdFilter.requestId(request), exception.getClass().getSimpleName());
        return failure(ApiError.INTERNAL_ERROR, request);
    }

    private ResponseEntity<ApiResponse<Void>> failure(ApiError error, HttpServletRequest request) {
        return ResponseEntity.status(error.status())
                .body(ApiResponse.failure(error, RequestIdFilter.requestId(request)));
    }
}
