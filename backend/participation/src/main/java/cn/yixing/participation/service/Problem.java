package cn.yixing.participation.service;

public class Problem extends RuntimeException {
    public final int status;
    public final String code;
    public final Object data;

    public Problem(int status, String code, String message) {
        this(status, code, message, null);
    }

    public Problem(int status, String code, String message, Object data) {
        super(message);
        this.status = status;
        this.code = code;
        this.data = data;
    }

    public static Problem forbidden() {
        return new Problem(403, "FORBIDDEN", "账号、实名状态或归属不允许此操作");
    }

    public static Problem unauthorized() {
        return new Problem(401, "UNAUTHORIZED", "登录已失效，请重新登录");
    }

    public static Problem missing() {
        return new Problem(404, "NOT_FOUND", "找不到活动或报名");
    }

    public static Problem invalid() {
        return new Problem(400, "INVALID_INPUT", "请检查输入参数、服务内容与分钟数");
    }
}
