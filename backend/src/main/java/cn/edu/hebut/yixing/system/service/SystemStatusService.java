package cn.edu.hebut.yixing.system.service;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.system.mapper.SystemProbeMapper;
import org.springframework.stereotype.Service;

@Service
public class SystemStatusService {
    private final SystemProbeMapper mapper;

    public SystemStatusService(SystemProbeMapper mapper) {
        this.mapper = mapper;
    }

    public DatabaseStatus databaseStatus() {
        if (!Integer.valueOf(1).equals(mapper.readProbe())) {
            throw new BusinessException(ApiError.DATABASE_UNAVAILABLE);
        }
        return new DatabaseStatus(true, 1);
    }

    public record DatabaseStatus(boolean databaseReachable, int probe) { }
}
