package cn.edu.hebut.yixing.common;

import org.springframework.http.HttpStatus;

public enum ApiError {
    BAD_REQUEST(HttpStatus.BAD_REQUEST, "请求参数不符合要求"),
    INVALID_DISPLAY_NAME(HttpStatus.BAD_REQUEST, "显示名须为1至50字符的文本，不能包含控制字符"),
    INVALID_CONTACT(HttpStatus.BAD_REQUEST, "联系方式须为最多100字符的文本，不能包含控制字符，留空可清除"),
    PROFILE_FIELDS_INVALID(HttpStatus.BAD_REQUEST, "仅允许修改显示名和联系方式，至少提供一个字段"),
    LOGIN_FAILED(HttpStatus.UNAUTHORIZED, "账号或密码错误"),
    USERNAME_TAKEN(HttpStatus.CONFLICT, "账号已存在，请更换账号"),
    UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "请先登录或重新登录"),
    FORBIDDEN(HttpStatus.FORBIDDEN, "没有权限访问该内容"),
    NOT_FOUND(HttpStatus.NOT_FOUND, "请求的资源不存在"),
    METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "请求方法不支持"),
    CONFLICT(HttpStatus.CONFLICT, "数据已变更，请刷新后重试"),
    ROLE_HAS_BUSINESS(HttpStatus.CONFLICT, "账号已有活动、报名或服务关联，不能变更角色"),
    UNSUPPORTED_MEDIA_TYPE(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "请求内容类型不支持"),
    STUDENT_NUMBER_TAKEN(HttpStatus.CONFLICT, "学号已被其他账号使用，请核对"),
    FILE_TOO_LARGE(HttpStatus.PAYLOAD_TOO_LARGE, "文件超过允许的大小"),
    UNSUPPORTED_PROOF(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "证明仅支持内容与类型一致的 JPEG 或 PNG"),
    PROOF_STORAGE_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "证明存储尚未配置或暂时不可用"),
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
