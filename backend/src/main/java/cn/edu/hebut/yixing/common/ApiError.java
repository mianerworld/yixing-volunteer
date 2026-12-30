package cn.edu.hebut.yixing.common;

import org.springframework.http.HttpStatus;

public enum ApiError {
    BAD_REQUEST(HttpStatus.BAD_REQUEST, "请求参数不符合要求"),
    LOGIN_FAILED(HttpStatus.UNAUTHORIZED, "账号或密码错误"),
    USERNAME_TAKEN(HttpStatus.CONFLICT, "账号已存在，请更换账号"),
    UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "请先登录或重新登录"),
    FORBIDDEN(HttpStatus.FORBIDDEN, "没有权限访问该内容"),
    NOT_FOUND(HttpStatus.NOT_FOUND, "请求的资源不存在"),
    METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "请求方法不支持"),
    CONFLICT(HttpStatus.CONFLICT, "数据已变更，请刷新后重试"),
    UNSUPPORTED_MEDIA_TYPE(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "请求内容类型不支持"),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "服务暂时不可用，请稍后重试"),
    DATABASE_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "数据库暂时不可用");

    private final HttpStatus status;
    private final String message;

    ApiError(HttpStatus status, String message) {
        this.status = status;
        this.message = message;
    }

    public HttpStatus status() {
        return status;
    }

    public String message() {
        return message;
    }
}
