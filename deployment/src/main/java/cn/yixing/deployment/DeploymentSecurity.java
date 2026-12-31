package cn.yixing.deployment;

import cn.edu.hebut.yixing.auth.AccountMapper;
import cn.edu.hebut.yixing.auth.JwtAuthenticationFilter;
import cn.edu.hebut.yixing.auth.JwtService;
import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
public class DeploymentSecurity {
    @Bean
    public SecurityFilterChain applicationSecurity(HttpSecurity http, JwtService tokens,
            AccountMapper accounts, ObjectMapper json) throws Exception {
        http.csrf(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, "/", "/index.html", "/assets/**", "/favicon.ico",
                                "/mark.svg", "/welcome.png", "/trail.svg").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/login", "/api/auth/register").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/system/health", "/api/activities",
                                "/api/activities/*", "/api/rankings", "/api/files/activity-images/*").permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((request, response, error) -> {
                            response.setStatus(401);
                            response.setContentType("application/json;charset=UTF-8");
                            json.writeValue(response.getOutputStream(), ApiResponse.failure(ApiError.UNAUTHORIZED,
                                    RequestIdFilter.requestId(request)));
                        })
                        .accessDeniedHandler((request, response, error) -> {
                            response.setStatus(403);
                            response.setContentType("application/json;charset=UTF-8");
                            json.writeValue(response.getOutputStream(), ApiResponse.failure(ApiError.FORBIDDEN,
                                    RequestIdFilter.requestId(request)));
                        }));
        http.addFilterBefore(new JwtAuthenticationFilter(tokens, accounts, json),
                UsernamePasswordAuthenticationFilter.class);
        http.addFilterAfter(new BusinessPrincipalFilter(tokens, json), JwtAuthenticationFilter.class);
        return http.build();
    }
}
