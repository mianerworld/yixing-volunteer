package cn.edu.hebut.yixing.common;

import java.util.Objects;

public class BusinessException extends RuntimeException {
    private final ApiError error;

    public BusinessException(ApiError error) {
        super(Objects.requireNonNull(error).message());
        this.error = error;
    }

    public ApiError error() {
        return error;
    }
}
