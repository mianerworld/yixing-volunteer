package cn.yixing.participation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import cn.yixing.participation.controller.ParticipationController;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

class FormalJwtTest {
    private final SecurityConfig config = new SecurityConfig();
    private final SecretKey key = config.formalKey(Base64.getEncoder().encodeToString(new byte[32]));

    private String token(String issuer, String audience, String version, boolean issuedAt) {
        var claims = JwtClaimsSet.builder().subject("21").issuer(issuer).audience(List.of(audience))
                .expiresAt(Instant.now().plusSeconds(300)).claim(version, 7);
        if (issuedAt) claims.issuedAt(Instant.now());
        return new NimbusJwtEncoder(new ImmutableSecret<>(key)).encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(), claims.build())).getTokenValue();
    }

    @Test
    void acceptsAuthServiceContractAndReadsVer() {
        var jwt = config.decoder(key, new MockEnvironment()).decode(token("yixing", "yixing-web", "ver", true));
        assertThat(ParticipationController.identity(jwt).id()).isEqualTo(21);
        assertThat(ParticipationController.identity(jwt).tokenVersion()).isEqualTo(7);
    }

    @Test
    void rejectsWrongIssuerAudienceMissingIssuedAtAndLegacyVersion() {
        var decoder = config.decoder(key, new MockEnvironment());
        for (String token : List.of(token("other", "yixing-web", "ver", true),
                token("yixing", "other", "ver", true), token("yixing", "yixing-web", "ver", false),
                token("yixing", "yixing-web", "tokenVersion", true))) {
            assertThatThrownBy(() -> decoder.decode(token)).isInstanceOf(JwtException.class);
        }
    }

    @Test
    void demoContractIsExplicitlyLimitedToDemoProfile() {
        var environment = new MockEnvironment();
        environment.setActiveProfiles("participation-demo");
        var jwt = config.decoder(key, environment).decode(token("demo", "demo", "ver", true));
        assertThat(ParticipationController.identity(jwt).tokenVersion()).isEqualTo(7);
    }
}
