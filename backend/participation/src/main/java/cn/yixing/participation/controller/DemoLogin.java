package cn.yixing.participation.controller;

import cn.yixing.participation.mapper.ParticipationMapper;
import cn.yixing.participation.service.Problem;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Map;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

// Local fixture adapter for the existing Vue login. Excluded by default.
@Profile("participation-demo")
@RestController
class DemoLogin {
    private static final Map<String, Long> USERS = Map.of(
            "vol_a", 11L, "vol_b", 12L, "vol_c", 13L, "org_a", 21L, "org_b", 22L);
    private final ParticipationMapper mapper;
    private final NimbusJwtEncoder encoder;
    private final byte[] secret;

    DemoLogin(ParticipationMapper mapper, SecretKey key, @Value("${DEMO_PASSWORD}") String password) {
        if (password.isBlank() || password.length() < 12) {
            throw new IllegalArgumentException("演示口令至少 12 位");
        }
        this.mapper = mapper;
        encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
        secret = password.getBytes(StandardCharsets.UTF_8);
    }

    record Credentials(String username, String password) {}

    @PostMapping("/api/auth/login")
    Api login(@RequestBody Credentials input) {
        if (input.username() == null || !USERS.containsKey(input.username()) || input.password() == null
                || !MessageDigest.isEqual(secret, input.password().getBytes(StandardCharsets.UTF_8))) {
            throw Problem.unauthorized();
        }
        var user = mapper.account(USERS.get(input.username()));
        if (user == null || !user.username().equals(input.username()) || !"ACTIVE".equals(user.status())
                || "ADMIN".equals(user.role())) {
            throw Problem.forbidden();
        }
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().subject(Long.toString(user.id())).issuedAt(now)
                .expiresAt(now.plusSeconds(3600)).claim("tokenVersion", user.tokenVersion()).build();
        var token = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims));
        return Api.ok(Map.of("accessToken", token.getTokenValue(), "expiresIn", 3600,
                "tokenType", "Bearer", "user", ParticipationController.profile(user)));
    }
}
