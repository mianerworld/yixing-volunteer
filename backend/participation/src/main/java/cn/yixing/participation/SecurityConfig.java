package cn.yixing.participation;

import cn.yixing.participation.controller.Api;
import cn.yixing.participation.service.Problem;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
class SecurityConfig {
    @Bean
    SecretKey key(@Value("${JWT_SECRET:}") String secret,
                  @Value("${JWT_SECRET_BASE64:}") String formalSecret) {
        byte[] bytes = formalSecret.isBlank() ? secret.getBytes(StandardCharsets.UTF_8)
                : Base64.getDecoder().decode(formalSecret);
        if (bytes.length < 32) {
            throw new IllegalArgumentException("JWT_SECRET 至少 32 字节");
        }
        return new SecretKeySpec(bytes, "HmacSHA256");
    }

    @Bean
    SecurityFilterChain api(HttpSecurity http, SecretKey key, ObjectMapper json,
                            @Value("${JWT_SECRET_BASE64:}") String formalSecret) throws Exception {
        NimbusJwtDecoder demoDecoder = NimbusJwtDecoder.withSecretKey(key).build();
        demoDecoder.setJwtValidator(new JwtTimestampValidator(Duration.ZERO));
        JwtDecoder decoder = formalSecret.isBlank() ? demoDecoder : new FormalJwtDecoder(key);
        AuthenticationEntryPoint unauthorized = (request, response, error) -> {
            response.setStatus(401);
            response.setContentType("application/json;charset=UTF-8");
            json.writeValue(response.getOutputStream(), Api.error(Problem.unauthorized()));
        };
        return http.csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.requestMatchers("/api/auth/login", "/api/rankings").permitAll()
                        .anyRequest().authenticated())
                .oauth2ResourceServer(server -> server.jwt(jwt -> jwt.decoder(decoder))
                        .authenticationEntryPoint(unauthorized))
                .exceptionHandling(errors -> errors.authenticationEntryPoint(unauthorized)).build();
    }
}
