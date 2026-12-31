package cn.yixing.participation.activity;

import cn.yixing.participation.activity.ActivityStore.Application;
import cn.yixing.participation.activity.ActivityStore.Event;
import cn.yixing.participation.activity.ActivityStore.Version;
import cn.yixing.participation.mapper.ParticipationMapper;
import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ActivityServiceTest {
    private static final ZoneOffset BEIJING = ZoneOffset.ofHours(8);
    private final ActivityStore db = mock(ActivityStore.class);
    private final ActivityExpiry expiry = mock(ActivityExpiry.class);
    private final ParticipationMapper users = mock(ParticipationMapper.class);
    private final ActivityImages images = mock(ActivityImages.class);
    private final ActivityService service = new ActivityService(db, expiry, new ParticipationService(users), images);
    private final Identity owner = new Identity(21, 0);
    private final Identity admin = new Identity(1, 0);
    private final LocalDateTime start = LocalDateTime.of(2027, 1, 10, 9, 0);
    private final LocalDateTime end = start.plusHours(2);
    private final LocalDateTime deadline = start.minusHours(1);

    @BeforeEach
    void setup() {
        when(db.summarySnapshot(org.mockito.ArgumentMatchers.anyLong()))
                .thenReturn(new ActivityStore.SummarySnapshot(null, null));
        when(users.account(21)).thenReturn(new Account(21, "org", "组织", "ORGANIZATION",
                "ACTIVE", "APPROVED", 0));
        when(users.account(1)).thenReturn(new Account(1, "admin", "管理员", "ADMIN",
                "ACTIVE", "UNSUBMITTED", 0));
        when(db.now()).thenReturn(start.minusDays(1));
        when(db.event(101, true)).thenReturn(new Event(101, 21, 3, 1001L, 1002L));
        when(db.version(1001)).thenReturn(version(1001, 1, null, "FROZEN", 50, start, end));
        when(db.version(1002)).thenReturn(version(1002, 2, 1001L, "DRAFT", 35, start, end));
    }

    private Version version(long id, int number, Long base, String state, int capacity,
                            LocalDateTime begin, LocalDateTime finish) {
        return new Version(id, 101, number, base, 1, 1001L, state, "净滩", "环保", "海边",
                "<p>公益活动</p>", capacity, deadline, begin, finish);
    }

    @Test
    void changingOnlyStartWithBookingsIsRejected() {
        var patch = new ActivityService.Patch(1002L, 1, 1001L, null, null, null,
                start.plusMinutes(30).atOffset(BEIJING), null, null, null, null);
        Problem error = assertThrows(Problem.class, () -> service.patch(owner, 101, patch, true));
        assertEquals(409, error.status);
        verify(db, never()).patch(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.anyLong(),
                org.mockito.ArgumentMatchers.anyInt(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
    }

    @Test
    void changingOnlyEndWithBookingsIsRejected() {
        var patch = new ActivityService.Patch(1002L, 1, 1001L, null, null, null, null,
                end.plusMinutes(30).atOffset(BEIJING), null, null, null);
        assertEquals(409, assertThrows(Problem.class, () -> service.patch(owner, 101, patch, true)).status);
        verify(db, never()).patch(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.anyLong(),
                org.mockito.ArgumentMatchers.anyInt(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
    }

    @Test
    void submitFreezesCandidateWithoutPublishing() {
        when(db.clearDraft(101, 1002)).thenReturn(1);
        when(db.freeze(1002, 1)).thenReturn(1);
        when(db.insertApplication(101, 1002, end)).thenReturn(801L);
        var result = service.submit(owner, 101, new ActivityService.Submission(1002L, 1001L, 1), true);
        assertEquals("PENDING", result.status());
        assertEquals(end.atOffset(BEIJING), result.expiresAt());
        verify(db).clearDraft(101, 1002);
        verify(db).freeze(1002, 1);
        verify(db, never()).publish(101, 1002);
    }

    @Test
    void approvalChecksLockedLatestCountAndKeepsPending() {
        when(db.applicationActivity(801)).thenReturn(101L);
        when(db.event(101, true)).thenReturn(new Event(101, 21, 40, 1001L, null));
        when(db.application(801, true)).thenReturn(new Application(801, 101, 1002,
                "PENDING", end, null, null, null));
        when(db.version(1002)).thenReturn(version(1002, 2, 1001L, "FROZEN", 35, start, end));
        var decision = new ActivityService.Decision(1002L, 1001L, "APPROVED", null);
        Problem error = assertThrows(Problem.class, () -> service.decide(admin, 801, decision, true));
        assertEquals("CAPACITY_CONFLICT", error.code);
        assertEquals(40, ((java.util.Map<?, ?>) error.data).get("registeredCount"));
        verify(db, never()).decide(801, "APPROVED", 1, null);
        verify(db, never()).publish(101, 1002);
    }

    @Test
    void approvalOnlySwitchesEffectivePointer() {
        when(db.applicationActivity(801)).thenReturn(101L);
        when(db.event(101, true)).thenReturn(new Event(101, 21, 30, 1001L, null));
        when(db.application(801, true)).thenReturn(new Application(801, 101, 1002,
                "PENDING", end, null, null, null));
        when(db.version(1002)).thenReturn(version(1002, 2, 1001L, "FROZEN", 35, start, end));
        when(db.decide(801, "APPROVED", 1, null)).thenReturn(1);
        var decision = new ActivityService.Decision(1002L, 1001L, "APPROVED", null);
        var result = service.decide(admin, 801, decision, true);
        assertEquals(1002L, result.effectiveVersionId());
        assertEquals(30, result.registeredCount());
        verify(db).publish(101, 1002);
    }

    @Test
    void expiredCandidateIsRecorded() {
        when(db.now()).thenReturn(start);
        ActivityExpiry real = new ActivityExpiry(db);
        when(db.event(101, true)).thenReturn(new Event(101, 21, 0, 1001L, null));
        when(db.pending(101)).thenReturn(new Application(801, 101, 1002,
                "PENDING", end.plusHours(1), null, null, null));
        when(db.version(1002)).thenReturn(version(1002, 2, 1001L, "FROZEN", 35,
                start.minusDays(2), start.minusHours(1)));
        real.expire(101);
        verify(db).expire(801);
    }

    @Test
    void expiryCrossingAfterLockCommitsBeforeConflictResponse() {
        when(db.now()).thenReturn(start);
        when(db.applicationActivity(801)).thenReturn(101L);
        when(db.event(101, true)).thenReturn(new Event(101, 21, 3, 1001L, null));
        when(db.application(801, true)).thenReturn(new Application(801, 101, 1002,
                "PENDING", end.plusHours(1), null, null, null));
        when(db.version(1002)).thenReturn(version(1002, 2, 1001L, "FROZEN", 35,
                start.minusDays(2), start.minusHours(1)));
        var decision = new ActivityService.Decision(1002L, 1001L, "APPROVED", null);
        assertNull(service.decide(admin, 801, decision, true));
        verify(db).expire(801);
        verify(db, never()).publish(101, 1002);
    }

    @Test
    void staleRevisionCannotOverwriteDraft() {
        var patch = new ActivityService.Patch(1002L, 2, 1001L, "覆盖", null, null,
                null, null, null, null, null);
        assertEquals(409, assertThrows(Problem.class, () -> service.patch(owner, 101, patch, true)).status);
    }

    @Test
    void anotherOrganizationCannotEdit() {
        when(db.event(101, true)).thenReturn(new Event(101, 22, 3, 1001L, 1002L));
        var patch = new ActivityService.Patch(1002L, 1, 1001L, "越权", null, null,
                null, null, null, null, null);
        assertEquals(403, assertThrows(Problem.class, () -> service.patch(owner, 101, patch, true)).status);
    }

    @Test
    void rejectingFirstApplicationReturnsNoEffectiveVersion() {
        when(db.applicationActivity(801)).thenReturn(101L);
        when(db.event(101, true)).thenReturn(new Event(101, 21, 0, null, null));
        when(db.application(801, true)).thenReturn(new Application(801, 101, 1002,
                "PENDING", deadline, null, null, null));
        when(db.version(1002)).thenReturn(version(1002, 1, null, "FROZEN", 50, start, end));
        when(db.decide(801, "REJECTED", 1, "请补充介绍")).thenReturn(1);
        var result = service.decide(admin, 801,
                new ActivityService.Decision(1002L, null, "REJECTED", "请补充介绍"), true);
        assertEquals("REJECTED", result.status());
        assertNull(result.effectiveVersionId());
        assertEquals(0, result.registeredCount());
        verify(db, never()).publish(org.mockito.ArgumentMatchers.anyLong(),
                org.mockito.ArgumentMatchers.anyLong());
    }
    @Test
    void firstSubmissionCannotPassDeadline() {
        when(db.event(101, true)).thenReturn(new Event(101, 21, 0, null, 1002L));
        when(db.version(1002)).thenReturn(version(1002, 1, null, "DRAFT", 35, start, end));
        when(db.now()).thenReturn(deadline);
        var request = new ActivityService.Submission(1002L, null, 1);
        assertEquals(409, assertThrows(Problem.class, () -> service.submit(owner, 101, request, true)).status);
        verify(db, never()).clearDraft(101, 1002);
    }

    @Test
    void frozenVersionCannotBeSavedOrSubmittedAgain() {
        when(db.event(101, true)).thenReturn(new Event(101, 21, 3, 1001L, null));
        var patch = new ActivityService.Patch(1002L, 1, 1001L, "覆盖", null, null,
                null, null, null, null, null);
        assertEquals(409, assertThrows(Problem.class, () -> service.patch(owner, 101, patch, true)).status);
        var request = new ActivityService.Submission(1002L, 1001L, 1);
        assertEquals(409, assertThrows(Problem.class, () -> service.submit(owner, 101, request, true)).status);
    }

    @Test
    void createAndPatchRemoveLinksAndUnsafeMarkup() {
        String dirty = "<p>正文<strong>加粗</strong><a href='https://example.org'>链接</a>"
                + "</p><script>alert(1)</script>";
        when(db.insertActivity(21)).thenReturn(102L);
        var input = new ActivityService.Input("标题", "环保", "公园", start.atOffset(BEIJING),
                end.atOffset(BEIJING), deadline.atOffset(BEIJING), 50, dirty);
        service.create(owner, input);
        var createValues = ArgumentCaptor.forClass(ActivityStore.Values.class);
        verify(db).insertVersion(org.mockito.ArgumentMatchers.eq(102L), org.mockito.ArgumentMatchers.eq(1),
                org.mockito.ArgumentMatchers.isNull(), org.mockito.ArgumentMatchers.isNull(), createValues.capture());
        assertEquals("<p>正文<strong>加粗</strong>链接</p>", createValues.getValue().descriptionHtml());
        when(db.patch(org.mockito.ArgumentMatchers.eq(101L), org.mockito.ArgumentMatchers.eq(1002L),
                org.mockito.ArgumentMatchers.eq(1), org.mockito.ArgumentMatchers.eq(1001L),
                org.mockito.ArgumentMatchers.any())).thenReturn(1);
        service.patch(owner, 101, new ActivityService.Patch(1002L, 1, 1001L, null, null, null,
                null, null, null, null, dirty), true);
        var patchValues = ArgumentCaptor.forClass(ActivityStore.Values.class);
        verify(db).patch(org.mockito.ArgumentMatchers.eq(101L), org.mockito.ArgumentMatchers.eq(1002L),
                org.mockito.ArgumentMatchers.eq(1), org.mockito.ArgumentMatchers.eq(1001L), patchValues.capture());
        assertEquals(createValues.getValue().descriptionHtml(), patchValues.getValue().descriptionHtml());
    }

    @Test
    void approvedActivityCreatesOneNewDraftWithoutPublishing() {
        when(db.event(101, true)).thenReturn(new Event(101, 21, 3, 1001L, null));
        when(db.versionOwner(1001)).thenReturn(21L);
        when(db.nextVersionNo(101)).thenReturn(3);
        when(db.copyVersion(101, 3, 1001L, 1001)).thenReturn(1003L);
        when(db.pointDraft(101, 1003)).thenReturn(1);
        var source = new ActivityService.DraftSource(1001L, 1001L);
        var result = service.newDraft(owner, 101, source, true);
        assertEquals(1003, result.draftVersionId());
        assertEquals(1001L, result.effectiveVersionId());
        assertEquals(3, result.registeredCount());
        verify(db).copyImages(101, 1001, 1003, 21);
        verify(db, never()).publish(101, 1003);
        when(db.event(101, true)).thenReturn(new Event(101, 21, 3, 1001L, 1003L));
        assertEquals(409, assertThrows(Problem.class, () -> service.newDraft(owner, 101, source, true)).status);
    }

    @Test
    void wrongBaselineAndForeignSourceCannotCreateDraft() {
        when(db.event(101, true)).thenReturn(new Event(101, 21, 3, 1001L, null));
        assertEquals(409, assertThrows(Problem.class, () -> service.newDraft(owner, 101,
                new ActivityService.DraftSource(1001L, 999L), true)).status);
        when(db.versionOwner(2001)).thenReturn(22L);
        assertEquals(403, assertThrows(Problem.class, () -> service.newDraft(owner, 101,
                new ActivityService.DraftSource(2001L, 1001L), true)).status);
        when(db.versionOwner(999)).thenReturn(null);
        assertEquals(404, assertThrows(Problem.class, () -> service.newDraft(owner, 101,
                new ActivityService.DraftSource(999L, 1001L), true)).status);
    }

    @Test
    void organizationDetailSeparatesDraftAndEffectiveCapacity() {
        when(db.event(101, false)).thenReturn(new Event(101, 21, 3, 1001L, 1002L));
        var result = service.organizationDetail(owner, 101);
        assertEquals(50, result.capacity());
        assertEquals(47, result.remainingCapacity());
        assertEquals(35, result.draftVersion().capacity());
        assertEquals(1001L, result.effectiveVersion().id());
        assertEquals("DRAFT", result.draftVersion().editState());
        when(db.event(101, false)).thenReturn(new Event(101, 22, 3, 1001L, 1002L));
        assertEquals(403, assertThrows(Problem.class, () -> service.organizationDetail(owner, 101)).status);
    }

    @Test
    void publicDetailOnlyUsesEffectiveVersionAndRejectsUnpublished() {
        when(db.event(101, false)).thenReturn(new Event(101, 21, 3, 1001L, 1002L));
        var result = service.published(101);
        assertEquals(1001L, result.effectiveVersionId());
        assertEquals(50, result.capacity());
        assertEquals(47, result.remainingCapacity());
        when(db.event(101, false)).thenReturn(new Event(101, 21, 0, null, 1002L));
        assertEquals(404, assertThrows(Problem.class, () -> service.published(101)).status);
    }

    @Test
    void reviewReturnsFrozenVersionsAndCapacityDiff() {
        when(db.application(801, false)).thenReturn(new Application(801, 101, 1002,
                "PENDING", end, null, null, null));
        when(db.event(101, false)).thenReturn(new Event(101, 21, 3, 1001L, null));
        var result = service.review(admin, 801);
        assertEquals(50, result.baseVersion().capacity());
        assertEquals(35, result.candidateVersion().capacity());
        assertEquals(java.util.Map.of("before", 50, "after", 35), result.diff().get("capacity"));
        assertEquals(3, result.registeredCount());
        assertEquals(end.atOffset(BEIJING), result.expiresAt());
        when(db.activityApplications(101, 20, 0)).thenReturn(java.util.List.of(
                new Application(801, 101, 1002, "PENDING", end, null, null, null)));
        when(db.activityApplicationCount(101)).thenReturn(1L);
        assertEquals(1, service.history(owner, 101, 1, 20).total());
    }

    @Test
    void rejectRequiresReasonAndNeverSwitchesPublicVersion() {
        when(db.applicationActivity(801)).thenReturn(101L);
        when(db.application(801, true)).thenReturn(new Application(801, 101, 1002,
                "PENDING", end, null, null, null));
        when(db.version(1002)).thenReturn(version(1002, 2, 1001L, "FROZEN", 35, start, end));
        var empty = new ActivityService.Decision(1002L, 1001L, "REJECTED", " ");
        assertEquals(400, assertThrows(Problem.class, () -> service.decide(admin, 801, empty, true)).status);
        when(db.decide(801, "REJECTED", 1, "补充说明")).thenReturn(1);
        var result = service.decide(admin, 801,
                new ActivityService.Decision(1002L, 1001L, "REJECTED", " 补充说明 "), true);
        assertEquals("REJECTED", result.status());
        assertEquals(1001L, result.effectiveVersionId());
        verify(db, never()).publish(101, 1002);
    }

    @Test
    void externalImageFailsBeforeActivityInsert() {
        var input = new ActivityService.Input("标题", "环保", "公园", start.atOffset(BEIJING),
                end.atOffset(BEIJING), deadline.atOffset(BEIJING), 50, "<img src='https://example.org/x.png'>");
        assertEquals(400, assertThrows(Problem.class, () -> service.create(owner, input)).status);
        verify(db, never()).insertActivity(21);
    }

    @Test
    void summaryRequiresEndedEffectiveActivityAndReplacesImageReferences() {
        assertEquals(409, assertThrows(Problem.class,
                () -> service.saveSummary(owner, 101, "<p>提前总结</p>")).status);
        verify(db, never()).saveSummary(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.anyString());
        when(db.now()).thenReturn(end);
        when(db.summaryUpdatedAt(101)).thenReturn(end);
        var result = service.saveSummary(owner, 101,
                "<p onclick='x()'>总结<strong>成果</strong></p><script>x()</script>");
        assertEquals("<p>总结<strong>成果</strong></p>", result.contentHtml());
        assertEquals(end.atOffset(BEIJING), result.updatedAt());
        verify(images).replaceSummary(101, 21, result.contentHtml());
        verify(db).saveSummary(101, result.contentHtml());
    }

    @Test
    void emptyOrExcessiveSummaryNeverChangesStoredContentOrImageReferences() {
        when(db.now()).thenReturn(end);
        for (String html : java.util.Arrays.asList(null, "", "<p> &nbsp;\u200b<br></p>",
                "<script>danger()</script>", "x".repeat(20001))) {
            assertEquals(400, assertThrows(Problem.class, () -> service.saveSummary(owner, 101, html)).status);
        }
        verify(db, never()).saveSummary(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.any());
        org.mockito.Mockito.verifyNoInteractions(images);
    }

    @Test
    void summaryBeforeExactEndAndByForeignOrganizationNeverChangesOriginal() {
        when(db.now()).thenReturn(end.minusNanos(1));
        assertEquals(409, assertThrows(Problem.class,
                () -> service.saveSummary(owner, 101, "<p>服务成果</p>")).status);
        when(db.now()).thenReturn(end);
        when(db.event(101, true)).thenReturn(new Event(101, 22, 3, 1001L, null));
        assertEquals(403, assertThrows(Problem.class,
                () -> service.saveSummary(owner, 101, "<p>其他组织修改</p>")).status);
        verify(db, never()).saveSummary(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.any());
        org.mockito.Mockito.verifyNoInteractions(images);
    }

    @Test
    void unpublishedActivityCannotReceiveSummaryEvenWhenItsDraftEnded() {
        when(db.now()).thenReturn(end.plusDays(1));
        when(db.event(101, true)).thenReturn(new Event(101, 21, 0, null, 1002L));
        assertEquals(409, assertThrows(Problem.class,
                () -> service.saveSummary(owner, 101, "<p>未发布活动</p>")).status);
        verify(db, never()).saveSummary(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void summaryReloadReturnsCanonicalContentAndBeijingUpdateTimeForOwnedActivity() {
        when(db.now()).thenReturn(end.plusDays(1));
        when(db.event(101, false)).thenReturn(new Event(101, 21, 3, 1001L, null));
        when(db.summarySnapshot(101)).thenReturn(new ActivityStore.SummarySnapshot(
                "<p>服务<strong>成果</strong></p><script>x()</script>", end));
        var result = service.organizationDetail(owner, 101);
        assertEquals("<p>服务<strong>成果</strong></p>", result.summaryHtml());
        assertEquals(true, result.summaryAllowed());
        assertEquals(end.atOffset(BEIJING), result.summaryUpdatedAt());
        verify(db).summarySnapshot(101);
        verify(db, never()).summaryUpdatedAt(101);
        when(db.summarySnapshot(101)).thenReturn(new ActivityStore.SummarySnapshot("<p>&nbsp;</p>", end));
        assertNull(service.organizationDetail(owner, 101).summaryHtml());
        assertNull(service.organizationDetail(owner, 101).summaryUpdatedAt());
    }
}
