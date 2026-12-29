package cn.edu.hebut.yixing.common;

import jakarta.servlet.RequestDispatcher;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

class ApiErrorControllerTest {
    @Test
    void convertsContainerErrorsAndDoesNotExposeTheirMessages() {
        ApiErrorController controller = new ApiErrorController();
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setAttribute(RequestDispatcher.ERROR_STATUS_CODE, 404);
        request.setAttribute(RequestDispatcher.ERROR_MESSAGE, "private-container-details");
        var missing = controller.error(request);
        assertThat(missing.getStatusCode().value()).isEqualTo(404);
        assertThat(missing.getBody().code()).isEqualTo("NOT_FOUND");
        assertThat(missing.getBody().message()).doesNotContain("private");
        request.setAttribute(RequestDispatcher.ERROR_STATUS_CODE, 599);
        assertThat(controller.error(request).getStatusCode().value()).isEqualTo(500);
        request.removeAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        assertThat(controller.error(request).getStatusCode().value()).isEqualTo(500);
    }
}
