package cn.yixing.deployment;

import java.nio.file.Files;
import java.nio.file.Path;

import cn.edu.hebut.yixing.auth.Account;
import cn.edu.hebut.yixing.auth.AccountMapper;
import cn.edu.hebut.yixing.auth.JwtService;
import cn.edu.hebut.yixing.security.UserRole;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import cn.yixing.participation.statistics.StatisticsService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:deployment;MODE=MySQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "spring.datasource.driver-class-name=org.h2.Driver",
    "security.jwt.secret-base64=dGVzdC1vbmx5LXlpeGluZy1rZXktbmV2ZXItdXNlLWluLXByb2R1Y3Rpb24="
})
@AutoConfigureMockMvc
class DeploymentIntegrationTest {
    @Autowired private MockMvc mvc;
    @Autowired private JwtService tokens;
    @MockitoBean private AccountMapper accounts;
    @MockitoBean private StatisticsService statistics;
    private Account account;

    @DynamicPropertySource
    static void storage(DynamicPropertyRegistry registry) throws Exception {
        Path root = Files.createTempDirectory("yixing-deployment-test-");
        registry.add("verification.proofs.directory", () -> root.resolve("proofs").toString());
        registry.add("yixing.activity-images.directory", () -> root.resolve("images").toString());
    }

    @BeforeEach
    void account() {
        account = new Account(11L, "vol_a", "!", "志愿者甲", UserRole.VOLUNTEER, "ACTIVE", 3, "APPROVED");
        when(accounts.byId(11L)).thenReturn(account);
    }

    @Test
    void oneFormalTokenSupportsAccountAndBusinessPrincipals() throws Exception {
        String bearer = "Bearer " + tokens.issue(account);
        mvc.perform(get("/api/users/me").header("Authorization", bearer)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.username").value("vol_a"));
        mvc.perform(get("/api/users/me/timeline").header("Authorization", bearer)).andExpect(status().isOk());
        verify(statistics).timeline(new Identity(11, 3), 1, 20);
    }

    @Test
    void liveDisableAndVersionChecksAlsoProtectBusinessRoutes() throws Exception {
        String bearer = "Bearer " + tokens.issue(account);
        when(accounts.byId(11L)).thenReturn(new Account(11L, "vol_a", "!", "甲", UserRole.VOLUNTEER,
                "DISABLED", 4, "APPROVED"));
        mvc.perform(get("/api/users/me/timeline").header("Authorization", bearer)).andExpect(status().isForbidden());
        when(accounts.byId(11L)).thenReturn(new Account(11L, "vol_a", "!", "甲", UserRole.VOLUNTEER,
                "ACTIVE", 4, "APPROVED"));
        mvc.perform(get("/api/users/me/timeline").header("Authorization", bearer))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void businessErrorsKeepTheirStatusAndAccountErrorsKeepTheirOwnAdvice() throws Exception {
        when(statistics.timeline(any(), anyInt(), anyInt())).thenThrow(Problem.forbidden());
        mvc.perform(get("/api/users/me/timeline").header("Authorization", "Bearer " + tokens.issue(account)))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(post("/api/auth/login").contentType("application/json").content("{}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BAD_REQUEST"));
    }

    @Test
    void noDemoLoginAndNoHtmlFallbackForApiFailures() throws Exception {
        mvc.perform(get("/api/users/me")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.data").isEmpty());
        mvc.perform(post("/api/auth/login").contentType("application/json")
                .content("{\"username\":\"vol_a\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/missing").header("Authorization", "Bearer " + tokens.issue(account)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }
    @Test
    void anonymousPublicRootAssetsAreReadableButPrivatePathsStayProtected() throws Exception {
        for (String path : new String[] {"/", "/index.html", "/mark.svg", "/welcome.png", "/trail.svg"}) {
            mvc.perform(get(path)).andExpect(status().isOk());
        }
        for (String path : new String[] {"/api/users/me", "/api/files/proofs/1", "/data/proofs/example.png",
                "/data/activity-images/example.png", "/config/runtime.json"}) {
            mvc.perform(get(path)).andExpect(status().isUnauthorized());
        }
    }

}
