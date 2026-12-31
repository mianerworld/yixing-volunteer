package cn.yixing.participation.activity;

import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ActivityExpiryBoundaryTest {
    private final ActivityStore db = mock(ActivityStore.class);
    private final ActivityExpiry expiry = new ActivityExpiry(db);
    private final LocalDateTime boundary = LocalDateTime.of(2030, 1, 10, 11, 0);

    private void given(LocalDateTime now, LocalDateTime expires, LocalDateTime candidateEnd, Long effective) {
        when(db.event(101, true)).thenReturn(new ActivityStore.Event(101, 21,
                effective == null ? 0 : 3, effective, null));
        when(db.pending(101)).thenReturn(new ActivityStore.Application(801, 101, 1002,
                "PENDING", expires, null, null, null));
        when(db.version(1002)).thenReturn(new ActivityStore.Version(1002, 101, 2, effective,
                1, effective, "FROZEN", "虚构边界", "测试", "测试地点", "<p>测试</p>",
                50, boundary.minusHours(3), boundary.minusHours(2), candidateEnd));
        when(db.now()).thenReturn(now);
    }

    @Test
    void firstApplicationExpiresAtExactDeadline() {
        given(boundary, boundary, boundary.plusHours(2), null);
        expiry.expire(101);
        verify(db).expire(801);
        verify(db, never()).publish(101, 1002);
    }

    @Test
    void reviewExpiresAtExactOriginalEnd() {
        given(boundary, boundary, boundary.plusHours(2), 1001L);
        expiry.expire(101);
        verify(db).expire(801);
        verify(db, never()).publish(101, 1002);
    }

    @Test
    void oneMicrosecondBeforeBothBoundariesStaysPending() {
        given(boundary.minusNanos(1000), boundary, boundary, 1001L);
        expiry.expire(101);
        verify(db, never()).expire(801);
    }

    @Test
    void oneMicrosecondAfterDeadlineExpires() {
        given(boundary.plusNanos(1000), boundary, boundary.plusHours(2), null);
        expiry.expire(101);
        verify(db).expire(801);
    }

    @Test
    void exactCandidateEndExpiresEvenWithLaterApplicationDeadline() {
        given(boundary, boundary.plusHours(2), boundary, 1001L);
        expiry.expire(101);
        verify(db).expire(801);
        verify(db, never()).publish(101, 1002);
    }
    @Test
    void firstApplicationOneMicrosecondBeforeDeadlineStaysPending() {
        given(boundary.minusNanos(1000), boundary, boundary.plusHours(2), null);
        expiry.expire(101);
        verify(db, never()).expire(801);
    }

    @Test
    void reviewOneMicrosecondAfterOriginalEndExpires() {
        given(boundary.plusNanos(1000), boundary, boundary.plusHours(2), 1001L);
        expiry.expire(101);
        verify(db).expire(801);
        verify(db, never()).publish(101, 1002);
    }
}
