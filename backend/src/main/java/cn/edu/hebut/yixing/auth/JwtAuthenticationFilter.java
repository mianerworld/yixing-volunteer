package cn.edu.hebut.yixing.auth;

import java.io.IOException;
import java.util.List;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.security.CurrentUser;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.web.filter.OncePerRequestFilter;

public class JwtAuthenticationFilter extends OncePerRequestFilter {
    private final JwtService tokens;
    private final AccountMapper accounts;
    private final ObjectMapper mapper;

    public JwtAuthenticationFilter(JwtService tokens, AccountMapper accounts, ObjectMapper mapper) {
        this.tokens = tokens;
        this.accounts = accounts;
        this.mapper = mapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return "POST".equals(request.getMethod())
                && ((request.getContextPath() + "/api/auth/login").equals(request.getRequestURI())
                || (request.getContextPath() + "/api/auth/register").equals(request.getRequestURI()));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null) {
            chain.doFilter(request, response);
            return;
        }
        ApiError error = authenticate(header);
        if (error != null) {
            SecurityContextHolder.clearContext();
            response.setStatus(error.status().value());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            mapper.writeValue(response.getOutputStream(),
                    ApiResponse.failure(error, RequestIdFilter.requestId(request)));
            return;
        }
        chain.doFilter(request, response);
    }

    private ApiError authenticate(String header) {
        if (header.length() > 8192 || !header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return ApiError.UNAUTHORIZED;
        }
        try {
            var jwt = tokens.decode(header.substring(7));
            long id = Long.parseLong(jwt.getSubject());
            Number version = jwt.getClaim("ver");
            if (id < 1 || version == null) {
                return ApiError.UNAUTHORIZED;
            }
            Account account = accounts.byId(id);
            if (account == null) {
                return ApiError.UNAUTHORIZED;
            }
            // Status precedes version so a disabled account returns 403 until restored
            if (!"ACTIVE".equals(account.status())) {
                return ApiError.FORBIDDEN;
            }
            if (version.longValue() != account.tokenVersion()
                    || !account.role().name().equals(jwt.getClaimAsString("role"))) {
                return ApiError.UNAUTHORIZED;
            }
            var user = new CurrentUser(account.id(), account.role(), account.tokenVersion());
            var auth = UsernamePasswordAuthenticationToken.authenticated(user, null,
                    List.of(new SimpleGrantedAuthority("ROLE_" + account.role().name())));
            SecurityContextHolder.getContext().setAuthentication(auth);
            return null;
        } catch (JwtException | IllegalArgumentException | ClassCastException exception) {
            return ApiError.UNAUTHORIZED;
        } catch (DataAccessResourceFailureException | TransientDataAccessResourceException exception) {
            return ApiError.DATABASE_UNAVAILABLE;
        } catch (DataAccessException exception) {
            return ApiError.INTERNAL_ERROR;
        }
    }
}
