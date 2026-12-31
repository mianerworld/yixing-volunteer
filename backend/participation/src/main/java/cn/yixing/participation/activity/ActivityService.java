package cn.yixing.participation.activity;

import cn.yixing.participation.activity.ActivityStore.Application;
import cn.yixing.participation.activity.ActivityStore.Event;
import cn.yixing.participation.activity.ActivityStore.Values;
import cn.yixing.participation.activity.ActivityStore.Version;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ActivityService {
    public record Input(String title, String category, String location, OffsetDateTime startTime,
                        OffsetDateTime endTime, OffsetDateTime registrationDeadline, Integer capacity,
                        String descriptionHtml) {}
    public record Patch(Long versionId, Integer draftRevision, Long baseVersionId, String title,
                        String category, String location, OffsetDateTime startTime, OffsetDateTime endTime,
                        OffsetDateTime registrationDeadline, Integer capacity, String descriptionHtml) {}
    public record DraftSource(Long sourceVersionId, Long baseVersionId) {}
    public record Submission(Long candidateVersionId, Long baseVersionId, Integer draftRevision) {}
    public record Decision(Long candidateVersionId, Long baseVersionId, String decision, String reason) {}
    public record VersionView(long id, int versionNo, Long sourceVersionId, Long baseVersionId,
                              int draftRevision, String editState, String title, String category, String location,
                              String descriptionHtml, int capacity, OffsetDateTime registrationDeadline,
                              OffsetDateTime startTime, OffsetDateTime endTime) {}
    public record DraftResult(long id, String status, long draftVersionId, int draftRevision,
                              Long sourceVersionId, Long baseVersionId, Long effectiveVersionId,
                              int registeredCount) {}
    public record ApplicationResult(long applicationId, String status, long candidateVersionId,
                                    OffsetDateTime expiresAt) {}
    public record DecisionResult(long applicationId, String status, Long effectiveVersionId,
                                 int registeredCount) {}
    public record OrganizationDetail(long id, String status, Long effectiveVersionId, Long draftVersionId,
                                     Integer capacity, int registeredCount, Integer remainingCapacity,
                                     VersionView effectiveVersion, VersionView draftVersion,
                                     Long applicationId, String applicationStatus, String summaryHtml, boolean summaryAllowed,
                                     OffsetDateTime summaryUpdatedAt) {}
    public record PublishedDetail(long id, long organizationId, long effectiveVersionId, String title,
                                  String category, String location, String descriptionHtml, int capacity,
                                  int registeredCount, int remainingCapacity, OffsetDateTime registrationDeadline,
                                  OffsetDateTime startTime, OffsetDateTime endTime) {}
    public record ReviewDetail(long applicationId, String status, VersionView baseVersion,
                               VersionView candidateVersion, Map<String, Object> diff,
                               int registeredCount, OffsetDateTime expiresAt, String reason) {}
    public record ReviewPage(List<ReviewDetail> items, int page, int pageSize, long total) {}
    public record OrganizationPage(List<OrganizationDetail> items, int page, int pageSize, long total) {}

    private static final ZoneOffset BEIJING = ZoneOffset.ofHours(8);
    private final ActivityStore db;
    private final ActivityExpiry expiry;
    private final ParticipationService accounts;
    private final ActivityImages images;

    public ActivityService(ActivityStore db, ActivityExpiry expiry, ParticipationService accounts, ActivityImages images) {
        this.db = db;
        this.expiry = expiry;
        this.accounts = accounts;
        this.images = images;
    }

    private static Problem conflict(String message) {
        return new Problem(409, "ACTIVITY_CONFLICT", message);
    }

    private static OffsetDateTime offset(LocalDateTime value) {
        return value == null ? null : value.atOffset(BEIJING);
    }

    private static LocalDateTime local(OffsetDateTime value) {
        return value == null ? null : value.atZoneSameInstant(BEIJING).toLocalDateTime();
    }

    private static boolean length(String value, int max) {
        return value != null && !value.isBlank() && value.strip().length() <= max;
    }

    private Values values(Input input) {
        if (input == null || !length(input.title(), 100) || !length(input.category(), 50)
                || !length(input.location(), 200) || input.descriptionHtml() == null
                || input.descriptionHtml().length() > 20000 || input.capacity() == null
                || input.capacity() < 1 || input.startTime() == null || input.endTime() == null
                || input.registrationDeadline() == null) {
            throw Problem.invalid();
        }
        LocalDateTime start = local(input.startTime());
        LocalDateTime end = local(input.endTime());
        LocalDateTime deadline = local(input.registrationDeadline());
        if (deadline.isAfter(start) || Duration.between(start, end).toMinutes() < 1) {
            throw Problem.invalid();
        }
        ActivityMarkup.references(input.descriptionHtml());
        String clean = ActivityMarkup.clean(input.descriptionHtml());
        return new Values(input.title().strip(), input.category().strip(), input.location().strip(), clean,
                input.capacity(), deadline, start, end);
    }

    private static Input merge(Version old, Patch patch) {
        return new Input(patch.title() == null ? old.title() : patch.title(),
                patch.category() == null ? old.category() : patch.category(),
                patch.location() == null ? old.location() : patch.location(),
                patch.startTime() == null ? offset(old.startTime()) : patch.startTime(),
                patch.endTime() == null ? offset(old.endTime()) : patch.endTime(),
                patch.registrationDeadline() == null ? offset(old.registrationDeadline())
                        : patch.registrationDeadline(),
                patch.capacity() == null ? old.capacity() : patch.capacity(),
                patch.descriptionHtml() == null ? old.descriptionHtml() : patch.descriptionHtml());
    }

    private static VersionView view(Version v) {
        if (v == null) {
            return null;
        }
        return new VersionView(v.id(), v.versionNo(), v.sourceVersionId(), v.baseVersionId(),
                v.draftRevision(), v.editState(), v.title(), v.category(), v.location(),
                v.descriptionHtml(), v.capacity(), offset(v.registrationDeadline()),
                offset(v.startTime()), offset(v.endTime()));
    }

    private Event owned(long activityId, Identity identity) {
        Event event = db.event(activityId, true);
        if (event == null) {
            throw Problem.missing();
        }
        if (event.organizationId() != identity.id()) {
            throw Problem.forbidden();
        }
        return event;
    }

    private void organization(Identity identity) {
        accounts.require(identity, "ORGANIZATION", true);
    }

    private static void checkCapacityAndTime(Event event, Values candidate, Version effective,
                                              LocalDateTime now) {
        if (candidate.capacity() < event.registeredCount()) {
            throw conflict("名额不能小于最新已报人数");
        }
        if (effective == null) {
            return;
        }
        if (event.registeredCount() > 0 && (!candidate.startTime().equals(effective.startTime())
                || !candidate.endTime().equals(effective.endTime()))) {
            throw conflict("已有报名，不能修改活动开始或结束时间");
        }
        if (!now.isBefore(effective.registrationDeadline())
                && candidate.registrationDeadline().isAfter(effective.registrationDeadline())) {
            throw conflict("报名已截止，不能重新开放报名");
        }
    }

    private static Values values(Version version) {
        return new Values(version.title(), version.category(), version.location(),
                version.descriptionHtml(), version.capacity(), version.registrationDeadline(),
                version.startTime(), version.endTime());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DraftResult create(Identity identity, Input input) {
        organization(identity);
        Values v = values(input);
        long activityId = db.insertActivity(identity.id());
        long draft = db.insertVersion(activityId, 1, null, null, v);
        db.pointDraft(activityId, draft);
        images.replace(activityId, draft, identity.id(), v.descriptionHtml());
        return new DraftResult(activityId, "DRAFT", draft, 1, null, null, null, 0);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DraftResult newDraft(Identity identity, long activityId, DraftSource request, boolean basePresent) {
        organization(identity);
        expiry.expire(activityId);
        Event event = owned(activityId, identity);
        if (request == null || !basePresent || request.sourceVersionId() == null
                || request.sourceVersionId() < 1) {
            throw Problem.invalid();
        }
        if (!Objects.equals(event.effectiveVersionId(), request.baseVersionId())
                || event.draftVersionId() != null || db.pending(activityId) != null) {
            throw conflict("活动基线已变化，或已有草稿、待审申请");
        }
        Version effective = event.effectiveVersionId() == null ? null : db.version(event.effectiveVersionId());
        if (effective != null && !db.now().isBefore(effective.endTime())) {
            throw conflict("活动已结束，不能创建修改草稿");
        }
        Long sourceOwner = db.versionOwner(request.sourceVersionId());
        if (sourceOwner == null) {
            throw Problem.missing();
        }
        if (sourceOwner != identity.id()) {
            throw Problem.forbidden();
        }
        Version source = db.version(request.sourceVersionId());
        if (source.activityId() != activityId || !"FROZEN".equals(source.editState())
                || (!Objects.equals(event.effectiveVersionId(), source.id())
                && !db.rejectedOrExpired(source.id()))) {
            throw conflict("复制来源不属于当前活动的可重提版本");
        }
        images.validate(identity.id(), "DESCRIPTION", source.descriptionHtml());
        long draft = db.copyVersion(activityId, db.nextVersionNo(activityId), event.effectiveVersionId(),
                source.id());
        db.copyImages(activityId, source.id(), draft, identity.id());
        if (db.pointDraft(activityId, draft) != 1) {
            throw conflict("活动已有草稿");
        }
        return new DraftResult(activityId, "DRAFT", draft, 1, source.id(),
                event.effectiveVersionId(), event.effectiveVersionId(), event.registeredCount());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DraftResult patch(Identity identity, long activityId, Patch request, boolean basePresent) {
        organization(identity);
        Event event = owned(activityId, identity);
        if (request == null || !basePresent || request.versionId() == null || request.versionId() < 1
                || request.draftRevision() == null || request.draftRevision() < 1) {
            throw Problem.invalid();
        }
        Version draft = db.version(request.versionId());
        if (!Objects.equals(event.draftVersionId(), request.versionId()) || draft == null
                || !"DRAFT".equals(draft.editState()) || draft.draftRevision() != request.draftRevision()
                || !Objects.equals(draft.baseVersionId(), request.baseVersionId())
                || !Objects.equals(event.effectiveVersionId(), request.baseVersionId())) {
            throw conflict("草稿版本或修订号已变化，请刷新");
        }
        Values candidate = values(merge(draft, request));
        Version effective = event.effectiveVersionId() == null ? null : db.version(event.effectiveVersionId());
        checkCapacityAndTime(event, candidate, effective, db.now());
        if (db.patch(activityId, draft.id(), draft.draftRevision(), draft.baseVersionId(), candidate) != 1) {
            throw conflict("草稿已被其他人修改");
        }
        images.replace(activityId, draft.id(), identity.id(), candidate.descriptionHtml());
        return new DraftResult(activityId, "DRAFT", draft.id(), draft.draftRevision() + 1,
                draft.sourceVersionId(), draft.baseVersionId(), event.effectiveVersionId(),
                event.registeredCount());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ApplicationResult submit(Identity identity, long activityId, Submission request,
                                    boolean basePresent) {
        organization(identity);
        expiry.expire(activityId);
        Event event = owned(activityId, identity);
        if (request == null || !basePresent || request.candidateVersionId() == null
                || request.candidateVersionId() < 1 || request.draftRevision() == null
                || request.draftRevision() < 1) {
            throw Problem.invalid();
        }
        Version draft = db.version(request.candidateVersionId());
        if (!Objects.equals(event.draftVersionId(), request.candidateVersionId()) || draft == null
                || !"DRAFT".equals(draft.editState()) || draft.draftRevision() != request.draftRevision()
                || !Objects.equals(event.effectiveVersionId(), request.baseVersionId())
                || !Objects.equals(draft.baseVersionId(), request.baseVersionId())
                || db.pending(activityId) != null) {
            throw conflict("草稿、基线或待审状态已变化");
        }
        Version effective = event.effectiveVersionId() == null ? null : db.version(event.effectiveVersionId());
        LocalDateTime now = db.now();
        checkCapacityAndTime(event, values(draft), effective, now);
        if (effective == null && !now.isBefore(draft.registrationDeadline())) {
            throw conflict("首次申请已到报名截止时间");
        }
        if (effective != null && !now.isBefore(effective.endTime())) {
            throw conflict("原活动已结束");
        }
        if (!now.isBefore(draft.endTime())) {
            throw conflict("候选活动已结束");
        }
        images.validate(identity.id(), "DESCRIPTION", draft.descriptionHtml());
        if (db.clearDraft(activityId, draft.id()) != 1 || db.freeze(draft.id(), draft.draftRevision()) != 1) {
            throw conflict("草稿状态已变化");
        }
        LocalDateTime expires = effective == null ? draft.registrationDeadline() : effective.endTime();
        long applicationId = db.insertApplication(activityId, draft.id(), expires);
        return new ApplicationResult(applicationId, "PENDING", draft.id(), offset(expires));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DecisionResult decide(Identity identity, long applicationId, Decision request,
                                 boolean basePresent) {
        accounts.require(identity, "ADMIN", false);
        Long activityId = db.applicationActivity(applicationId);
        if (activityId == null) {
            throw Problem.missing();
        }
        expiry.expire(activityId);
        Event event = db.event(activityId, true);
        Application application = db.application(applicationId, true);
        if (request == null || !basePresent || request.candidateVersionId() == null
                || !("APPROVED".equals(request.decision()) || "REJECTED".equals(request.decision()))) {
            throw Problem.invalid();
        }
        if (application == null || !"PENDING".equals(application.status())
                || application.candidateVersionId() != request.candidateVersionId()
                || !Objects.equals(event.effectiveVersionId(), request.baseVersionId())) {
            throw conflict("申请已处理或审核版本已变化");
        }
        Version candidate = db.version(application.candidateVersionId());
        if (candidate == null || !"FROZEN".equals(candidate.editState())
                || !Objects.equals(candidate.baseVersionId(), request.baseVersionId())) {
            throw conflict("候选版本已变化");
        }
        LocalDateTime now = db.now();
        if (!now.isBefore(application.expiresAt()) || !now.isBefore(candidate.endTime())) {
            db.expire(applicationId);
            return null;
        }
        String reason = request.reason() == null ? null : request.reason().strip();
        if ("REJECTED".equals(request.decision()) && (reason == null || reason.isBlank())) {
            throw Problem.invalid();
        }
        if (reason != null && reason.length() > 500) {
            throw Problem.invalid();
        }
        if ("APPROVED".equals(request.decision())) {
            Version effective = event.effectiveVersionId() == null ? null : db.version(event.effectiveVersionId());
            if (candidate.capacity() < event.registeredCount()) {
                int remaining = effective == null ? 0 : effective.capacity() - event.registeredCount();
                Map<String, Object> latest = new HashMap<>();
                latest.put("registeredCount", event.registeredCount());
                latest.put("remainingCapacity", remaining);
                latest.put("effectiveVersionId", event.effectiveVersionId());
                latest.put("applicationStatus", "PENDING");
                throw new Problem(409, "CAPACITY_CONFLICT", "名额小于最新已报人数", latest);
            }
            checkCapacityAndTime(event, values(candidate), effective, now);
            images.validate(event.organizationId(), "DESCRIPTION", candidate.descriptionHtml());
        }
        if (db.decide(applicationId, request.decision(), identity.id(), reason) != 1) {
            throw conflict("申请已处理");
        }
        if ("APPROVED".equals(request.decision())) {
            db.publish(activityId, candidate.id());
        }
        return new DecisionResult(applicationId, request.decision(),
                "APPROVED".equals(request.decision()) ? Long.valueOf(candidate.id()) : event.effectiveVersionId(),
                event.registeredCount());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public OrganizationDetail organizationDetail(Identity identity, long activityId) {
        organization(identity);
        expiry.expire(activityId);
        Event event = db.event(activityId, false);
        if (event == null) {
            throw Problem.missing();
        }
        if (event.organizationId() != identity.id()) {
            throw Problem.forbidden();
        }
        Version effective = event.effectiveVersionId() == null ? null : db.version(event.effectiveVersionId());
        Version draft = event.draftVersionId() == null ? null : db.version(event.draftVersionId());
        Application pending = db.currentApplication(activityId);
        var snapshot = db.summarySnapshot(activityId);
        String summary = ActivityMarkup.summary(snapshot.html());
        return new OrganizationDetail(activityId, effective == null ? "DRAFT" : "PUBLISHED",
                event.effectiveVersionId(), event.draftVersionId(), effective == null ? null : effective.capacity(),
                event.registeredCount(), effective == null ? null : effective.capacity() - event.registeredCount(),
                view(effective), view(draft), pending == null ? null : pending.id(),
                pending == null ? null : pending.status(), summary,
                effective != null && !db.now().isBefore(effective.endTime()),
                summary == null ? null : offset(snapshot.updatedAt()));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public OrganizationPage organizationPage(Identity identity, int page, int pageSize) {
        organization(identity);
        if (page < 1 || pageSize < 1 || pageSize > 100) {
            throw Problem.invalid();
        }
        List<OrganizationDetail> items = new ArrayList<>();
        for (long id : db.ownedActivityIds(identity.id(), pageSize, (page - 1L) * pageSize)) {
            items.add(organizationDetail(identity, id));
        }
        return new OrganizationPage(items, page, pageSize, db.ownedActivityCount(identity.id()));
    }

    public record Summary(long activityId, String contentHtml, OffsetDateTime updatedAt) {}

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Summary saveSummary(Identity identity, long activityId, String html) {
        organization(identity);
        Event event = owned(activityId, identity);
        Version effective = event.effectiveVersionId() == null ? null : db.version(event.effectiveVersionId());
        if (effective == null || db.now().isBefore(effective.endTime())) {
            throw conflict("活动结束后才能发布总结");
        }
        if (html == null || html.length() > 20000) throw Problem.invalid();
        ActivityMarkup.references(html);
        String clean = ActivityMarkup.summary(html);
        if (clean == null) throw new Problem(400, "EMPTY_SUMMARY", "请填写服务内容或实际成果，不能发布空总结");
        images.replaceSummary(activityId, identity.id(), clean);
        db.saveSummary(activityId, clean);
        return new Summary(activityId, clean, offset(db.summaryUpdatedAt(activityId)));
    }

    @Transactional(readOnly = true)
    public PublishedDetail published(long activityId) {
        Event event = db.event(activityId, false);
        if (event == null || event.effectiveVersionId() == null) {
            throw Problem.missing();
        }
        Version v = db.version(event.effectiveVersionId());
        return new PublishedDetail(activityId, event.organizationId(), v.id(), v.title(), v.category(),
                v.location(), v.descriptionHtml(), v.capacity(), event.registeredCount(),
                v.capacity() - event.registeredCount(), offset(v.registrationDeadline()), offset(v.startTime()),
                offset(v.endTime()));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ReviewDetail review(Identity identity, long applicationId) {
        accounts.require(identity, "ADMIN", false);
        Application application = db.application(applicationId, false);
        if (application == null) {
            throw Problem.missing();
        }
        expiry.expire(application.activityId());
        application = db.application(applicationId, false);
        return reviewSnapshot(application);
    }

    private ReviewDetail reviewSnapshot(Application application) {
        long applicationId = application.id();
        Version candidate = db.version(application.candidateVersionId());
        Version base = candidate.baseVersionId() == null ? null : db.version(candidate.baseVersionId());
        Event event = db.event(application.activityId(), false);
        Map<String, Object> diff = new HashMap<>();
        if (base != null) {
            compare(diff, "title", base.title(), candidate.title());
            compare(diff, "category", base.category(), candidate.category());
            compare(diff, "location", base.location(), candidate.location());
            compare(diff, "capacity", base.capacity(), candidate.capacity());
            compare(diff, "registrationDeadline", offset(base.registrationDeadline()),
                    offset(candidate.registrationDeadline()));
            compare(diff, "startTime", offset(base.startTime()), offset(candidate.startTime()));
            compare(diff, "endTime", offset(base.endTime()), offset(candidate.endTime()));
            compare(diff, "descriptionHtml", base.descriptionHtml(), candidate.descriptionHtml());
        }
        return new ReviewDetail(applicationId, application.status(), view(base), view(candidate), diff,
                event.registeredCount(), offset(application.expiresAt()), application.reason());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ReviewPage history(Identity identity, long activityId, int page, int pageSize) {
        var user = accounts.require(identity, null, false);
        Event event = db.event(activityId, false);
        if (event == null) {
            throw Problem.missing();
        }
        if (!"ADMIN".equals(user.role())
                && (!"ORGANIZATION".equals(user.role()) || event.organizationId() != identity.id())) {
            throw Problem.forbidden();
        }
        if (page < 1 || pageSize < 1 || pageSize > 100) {
            throw Problem.invalid();
        }
        expiry.expire(activityId);
        List<ReviewDetail> items = new ArrayList<>();
        for (Application application : db.activityApplications(activityId, pageSize, (page - 1L) * pageSize)) {
            items.add(reviewSnapshot(application));
        }
        return new ReviewPage(items, page, pageSize, db.activityApplicationCount(activityId));
    }

    private static void compare(Map<String, Object> diff, String field, Object before, Object after) {
        if (!Objects.equals(before, after)) {
            diff.put(field, Map.of("before", before, "after", after));
        }
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ReviewPage reviewPage(Identity identity, String status, int page, int pageSize) {
        accounts.require(identity, "ADMIN", false);
        if (page < 1 || pageSize < 1 || pageSize > 100
                || (status != null && !List.of("PENDING", "APPROVED", "REJECTED", "EXPIRED").contains(status))) {
            throw Problem.invalid();
        }
        for (long activityId : db.pendingIds()) {
            expiry.expire(activityId);
        }
        List<ReviewDetail> result = new ArrayList<>();
        for (Application application : db.applications(status, pageSize, (page - 1L) * pageSize)) {
            result.add(review(identity, application.id()));
        }
        return new ReviewPage(result, page, pageSize, db.applicationCount(status));
    }
}
