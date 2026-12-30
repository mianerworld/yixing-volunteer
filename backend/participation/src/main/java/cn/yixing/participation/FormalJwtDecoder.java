package cn.yixing.participation;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import javax.crypto.SecretKey;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

// Narrow adapter for the formal #11 issuer, not a second login implementation.
final class FormalJwtDecoder implements JwtDecoder {
    private final NimbusJwtDecoder decoder;

    FormalJwtDecoder(SecretKey key) {
        decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(new JwtTimestampValidator(Duration.ZERO),
                new JwtIssuerValidator("yixing"), jwt -> jwt.getExpiresAt() != null && jwt.getIssuedAt() != null
                        && !jwt.getIssuedAt().isAfter(Instant.now()) && jwt.getAudience().contains("yixing-web")
                        ? OAuth2TokenValidatorResult.success()
                        : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"))));
    }

    @Override
    public Jwt decode(String token) throws JwtException {
        Jwt jwt = decoder.decode(token);
        try {
            long version = Long.parseLong(String.valueOf(jwt.getClaims().get("ver")));
            if (version < 0 || Long.parseLong(jwt.getSubject()) < 1) {
                throw new NumberFormatException();
            }
            var claims = new HashMap<>(jwt.getClaims());
            claims.put("tokenVersion", version);
            return new Jwt(jwt.getTokenValue(), jwt.getIssuedAt(), jwt.getExpiresAt(), jwt.getHeaders(), claims);
        } catch (NumberFormatException exception) {
            throw new JwtException("Invalid formal identity");
        }
    }
}
