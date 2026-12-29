package cn.edu.hebut.yixing.system;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.system.mapper.SystemProbeMapper;
import cn.edu.hebut.yixing.system.service.SystemStatusService;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SystemStatusServiceTest {
    private final SystemProbeMapper mapper = mock(SystemProbeMapper.class);
    private final SystemStatusService service = new SystemStatusService(mapper);

    @Test
    void readsTheMapperInsteadOfReturningAnUnconditionalSuccess() {
        when(mapper.readProbe()).thenReturn(1);
        assertThat(service.databaseStatus()).isEqualTo(new SystemStatusService.DatabaseStatus(true, 1));
    }

    @Test
    void rejectsNullAndUnexpectedDatabaseResults() {
        when(mapper.readProbe()).thenReturn(null, 0);
        for (int attempt = 0; attempt < 2; attempt++) {
            assertThatThrownBy(service::databaseStatus).isInstanceOfSatisfying(BusinessException.class,
                    error -> assertThat(error.error()).isEqualTo(ApiError.DATABASE_UNAVAILABLE));
        }
    }

    @Test
    void propagatesConnectionFailureForTheUnifiedErrorHandler() {
        when(mapper.readProbe()).thenThrow(new DataAccessResourceFailureException("private database details"));
        assertThatThrownBy(service::databaseStatus).isInstanceOf(DataAccessResourceFailureException.class);
    }
}
