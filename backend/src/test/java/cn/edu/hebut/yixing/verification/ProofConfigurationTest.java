package cn.edu.hebut.yixing.verification;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.security.CurrentUser;
import cn.edu.hebut.yixing.security.UserRole;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ProofConfigurationTest {
    @Test
    void storageAndSizeMustBeExplicitAndAbsoluteBeforeAnyFileIsWritten() {
        var store = mock(VerificationStore.class);
        when(store.require(any(), eq(true))).thenReturn(new VerificationStore.State(3, "fixture", "ORGANIZATION",
                "ACTIVE", 0, "UNSUBMITTED", null, 0));
        var file = new MockMultipartFile("file", "x.png", "image/png", new byte[]{1});
        for (ProofService service : java.util.List.of(new ProofService(store, "", 0),
                new ProofService(store, "relative", 100), new ProofService(store, "/tmp", 5242881))) {
            assertThatThrownBy(() -> service.upload(new CurrentUser(3, UserRole.ORGANIZATION, 0), file))
                    .isInstanceOfSatisfying(BusinessException.class,
                            error -> assertThat(error.error()).isEqualTo(ApiError.PROOF_STORAGE_UNAVAILABLE));
        }
    }
}
