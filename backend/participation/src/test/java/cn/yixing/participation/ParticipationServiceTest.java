package cn.yixing.participation;

import cn.yixing.participation.mapper.ParticipationMapper;
import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.mapper.ParticipationMapper.Booking;
import cn.yixing.participation.mapper.ParticipationMapper.Event;
import cn.yixing.participation.mapper.ParticipationMapper.Version;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Confirmation;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InOrder;
import org.springframework.dao.DuplicateKeyException;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ParticipationServiceTest {
    final ParticipationMapper db = mock(ParticipationMapper.class);
    final ParticipationService service = new ParticipationService(db);
    final Identity volunteer = new Identity(11, 0);
    final Identity host = new Identity(22, 0);
    final LocalDateTime start = LocalDateTime.of(2026, 12, 1, 9, 0);
    final Confirmation present = new Confirmation("PRESENT", 60, "绘本导读");

    @BeforeEach
    void setup() {
        when(db.account(11)).thenReturn(new Account(11, "a", "甲", "VOLUNTEER", "ACTIVE", "APPROVED", 0));
        when(db.account(22)).thenReturn(new Account(22, "b", "乙", "ORGANIZATION", "ACTIVE", "APPROVED", 0));
        when(db.lockActivity(102)).thenReturn(new Event(102, 22, 19, 1002L));
        when(db.activityOf(501)).thenReturn(102L);
        when(db.lockRegistration(501)).thenReturn(new Booking(501, 102, "REGISTERED"));
        when(db.insertedId()).thenReturn(701L);
        time(7200);
    }

    void time(long seconds) {
        when(db.version(1002)).thenReturn(new Version(20, start, start, start.plusHours(2), start.plusSeconds(seconds)));
    }

    Problem rejected(int status, Runnable operation) {
        var error = assertThrows(Problem.class, operation::run);
        assertEquals(status, error.status);
        return error;
    }

    void noServiceRecord() {
        verify(db, never()).recordService(anyLong(), anyInt(), any(), anyLong());
    }

    @Test
    void lastSeatBeforeDeadline() {
        time(-1);
        when(db.reserve(102, 20)).thenReturn(1);
        assertEquals(701, service.register(volunteer, 102).id());
        InOrder order = inOrder(db);
        order.verify(db).lockActivity(102);
        order.verify(db).version(1002);
        order.verify(db).reserve(102, 20);
        order.verify(db).register(102, 11);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1})
    void closedAtOrAfterDeadline(int seconds) {
        time(seconds);
        assertEquals("CLOSED", rejected(409, () -> service.register(volunteer, 102)).code);
        verify(db, never()).reserve(anyLong(), anyInt());
    }

    @Test
    void fullDoesNotInsert() {
        time(-1);
        when(db.reserve(102, 20)).thenReturn(0);
        assertEquals("FULL", rejected(409, () -> service.register(volunteer, 102)).code);
        verify(db, never()).register(anyLong(), anyLong());
    }

    @Test
    void duplicateAfterReservationPropagatesConflict() {
        time(-1);
        when(db.reserve(102, 20)).thenReturn(1);
        when(db.register(102, 11)).thenThrow(new DuplicateKeyException("unique"));
        assertEquals("ALREADY_REGISTERED", rejected(409, () -> service.register(volunteer, 102)).code);
        verify(db, never()).insertedId();
    }

    @Test
    void unpublishedDoesNotReserve() {
        when(db.lockActivity(102)).thenReturn(new Event(102, 22, 0, null));
        rejected(404, () -> service.register(volunteer, 102));
        verify(db, never()).reserve(anyLong(), anyInt());
    }

    @Test
    void authorization() {
        rejected(401, () -> service.register(new Identity(11, 1), 102));
        rejected(401, () -> service.register(new Identity(99, 1), 102));
        rejected(403, () -> service.register(host, 102));
        rejected(403, () -> service.confirm(volunteer, 501, present));
        when(db.account(11)).thenReturn(new Account(11, "a", "甲", "VOLUNTEER", "ACTIVE", "PENDING", 0));
        rejected(403, () -> service.register(volunteer, 102));
        when(db.account(11)).thenReturn(new Account(11, "a", "甲", "VOLUNTEER", "DISABLED", "APPROVED", 0));
        rejected(403, () -> service.register(volunteer, 102));
        verify(db, never()).lockActivity(anyLong());
        verify(db, never()).activityOf(anyLong());
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 120})
    void acceptsEndpointsAtEnd(int minutes) {
        when(db.finish(501, "CONFIRMED", 22)).thenReturn(1);
        var result = service.confirm(host, 501, new Confirmation("PRESENT", minutes, " 导读 "));
        assertEquals(701L, result.serviceRecordId());
        InOrder order = inOrder(db);
        order.verify(db).finish(501, "CONFIRMED", 22);
        order.verify(db).recordService(501, minutes, "导读", 22);
    }

    @Test
    void invalidInputs() {
        for (var input : new Confirmation[]{new Confirmation("PRESENT", 0, "导读"),
                new Confirmation("PRESENT", 121, "导读"), new Confirmation("PRESENT", 60, " "),
                new Confirmation("PRESENT", null, "导读"), new Confirmation("PRESENT", 60, null),
                new Confirmation("PRESENT", 60, "读".repeat(2001)), new Confirmation("ABSENT", 1, null),
                new Confirmation("ABSENT", null, "导读"), new Confirmation("OTHER", null, null)}) {
            rejected(400, () -> service.confirm(host, 501, input));
        }
        verify(db, never()).finish(anyLong(), any(), anyLong());
        noServiceRecord();
    }

    @Test
    void acceptsContentAtLimit() {
        String content = "读".repeat(2000);
        when(db.finish(501, "CONFIRMED", 22)).thenReturn(1);
        service.confirm(host, 501, new Confirmation("PRESENT", 60, content));
        verify(db).recordService(501, 60, content, 22);
    }

    @Test
    void absentHasNoService() {
        when(db.finish(501, "ABSENT", 22)).thenReturn(1);
        var result = service.confirm(host, 501, new Confirmation("ABSENT", null, null));
        assertEquals("ABSENT", result.status());
        assertNull(result.serviceRecordId());
        when(db.lockRegistration(501)).thenReturn(new Booking(501, 102, "ABSENT"));
        assertEquals("ALREADY_HANDLED", rejected(409, () -> service.confirm(host, 501, present)).code);
        verify(db, never()).finish(501, "CONFIRMED", 22);
        noServiceRecord();
    }

    @Test
    void missingRegistrationBeforeOrAfterLock() {
        when(db.activityOf(999)).thenReturn(null);
        rejected(404, () -> service.confirm(host, 999, present));
        when(db.lockRegistration(501)).thenReturn(null);
        rejected(404, () -> service.confirm(host, 501, present));
        verify(db, never()).finish(anyLong(), any(), anyLong());
        noServiceRecord();
    }

    @Test
    void lostConfirmationRaceCannotCreditMinutes() {
        when(db.finish(501, "CONFIRMED", 22)).thenReturn(0);
        assertEquals("ALREADY_HANDLED", rejected(409, () -> service.confirm(host, 501, present)).code);
        verify(db).finish(501, "CONFIRMED", 22);
        noServiceRecord();
    }

    @Test
    void oneSecondBeforeEndCannotConfirm() {
        time(7199);
        assertEquals("NOT_ENDED", rejected(409, () -> service.confirm(host, 501, present)).code);
        verify(db, never()).finish(anyLong(), any(), anyLong());
        noServiceRecord();
    }

    @Test
    void otherOwnerCannotProcessAttendance() {
        when(db.lockActivity(102)).thenReturn(new Event(102, 21, 19, 1002L));
        rejected(403, () -> service.confirm(host, 501, present));
        rejected(403, () -> service.confirm(host, 501, new Confirmation("ABSENT", null, null)));
        verify(db, never()).finish(anyLong(), any(), anyLong());
        noServiceRecord();
    }
}
