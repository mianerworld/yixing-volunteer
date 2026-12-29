package cn.edu.hebut.yixing.system;

import cn.edu.hebut.yixing.system.mapper.SystemProbeMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DatabaseIntegrationTest {
    @Autowired
    private MockMvc mvc;

    @Autowired
    private SystemProbeMapper mapper;

    @Test
    void readsDatabaseThroughTheRealMybatisMapperAndHttpEndpoint() throws Exception {
        assertThat(mapper.readProbe()).isEqualTo(1);
        mvc.perform(get("/api/system/database")).andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("OK"))
                .andExpect(jsonPath("$.data.databaseReachable").value(true))
                .andExpect(jsonPath("$.data.probe").value(1));
    }
}
