package cn.yixing.deployment;

import java.io.IOException;
import java.util.HashMap;

import cn.edu.hebut.yixing.auth.JwtService;
import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.security.CurrentUser;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.web.filter.OncePerRequestFilter;

/** Adapts a verified, live account to the existing business controllers' Jwt contract. */
final class BusinessPrincipalFilter extends OncePerRequestFilter {
    private final JwtService tokens;
    private final ObjectMapper json;

    BusinessPrincipalFilter(JwtService tokens, ObjectMapper json) {
        this.tokens = tokens;
        this.json = json;
    }

    static boolean businessPath(String path) {
        return path.equals("/api/rankings") || path.equals("/api/statistics/dashboard")
                || path.equals("/api/users/me/timeline")
                || resource(path, "/api/activities") || resource(path, "/api/registrations")
                || resource(path, "/api/participation") || resource(path, "/api/organization/activities")
                || resource(path, "/api/admin/activity-review-applications")
                || resource(path, "/api/users/me/registrations")
                || resource(path, "/api/files/activity-images");
    }

    private static boolean resource(String path, String root) {
        return path.equals(root) || path.startsWith(root + "/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var context = SecurityContextHolder.getContext();
        var authentication = context.getAuthentication();
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (businessPath(path) && authentication != null
                && authentication.getPrincipal() instanceof CurrentUser user) {
            try {
                // The preceding account filter has checked signature, status, role and live session version.
                Jwt jwt = tokens.decode(request.getHeader("Authorization").substring(7));
                var claims = new HashMap<>(jwt.getClaims());
                claims.put("tokenVersion", user.tokenVersion());
                Jwt principal = new Jwt(jwt.getTokenValue(), jwt.getIssuedAt(), jwt.getExpiresAt(),
                        jwt.getHeaders(), claims);
                context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                        principal, null, authentication.getAuthorities()));
            } catch (JwtException exception) {
                context.setAuthentication(null);
                response.setStatus(401);
                response.setContentType("application/json;charset=UTF-8");
                json.writeValue(response.getOutputStream(),
                        ApiResponse.failure(ApiError.UNAUTHORIZED, RequestIdFilter.requestId(request)));
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
