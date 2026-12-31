package cn.yixing.participation;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.time.Instant;
import java.util.List;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertNull;

class FormalJwtDecoderTest {
    private final SecretKeySpec key = new SecretKeySpec(new byte[32], "HmacSHA256");

    private String signed(String issuer, String audience, Object version, long start, long end) {
        var encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
        var claims = JwtClaimsSet.builder().issuer(issuer).audience(List.of(audience)).subject("12")
                .issuedAt(Instant.now().plusSeconds(start)).expiresAt(Instant.now().plusSeconds(end))
                .claim("role", "VOLUNTEER").claim("ver", version).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    @Test void validatesFormalVersionWithoutChangingTokenOrIdentity() {
        String token = signed("yixing", "yixing-web", 3, -1, 60);
        var jwt = new FormalJwtDecoder(key).decode(token);
        assertEquals(3, ((Number) jwt.getClaim("ver")).longValue());
        assertNull(jwt.getClaim("tokenVersion"));
        assertEquals("12", jwt.getSubject());
        assertEquals(token, jwt.getTokenValue());
    }

    @Test void rejectsWrongIssuerAudienceExpiredFutureAndInvalidVersion() {
        var decoder = new FormalJwtDecoder(key);
        for (String token : List.of(signed("demo", "yixing-web", 0, -1, 60),
                signed("yixing", "other", 0, -1, 60), signed("yixing", "yixing-web", 0, -60, -1),
                signed("yixing", "yixing-web", 0, 60, 120), signed("yixing", "yixing-web", -1, -1, 60),
                signed("yixing", "yixing-web", "wrong", -1, 60), "malformed")) {
            assertThrows(JwtException.class, () -> decoder.decode(token));
        }
    }
}
