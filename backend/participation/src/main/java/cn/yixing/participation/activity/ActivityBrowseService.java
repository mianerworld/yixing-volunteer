package cn.yixing.participation.activity;

import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ActivityBrowseService {
    public record Card(long id, long effectiveVersionId, String title, String category, String location,
                       String organizationDisplayName, int capacity, int registeredCount, int remainingCapacity,
                       OffsetDateTime startTime, OffsetDateTime endTime, OffsetDateTime registrationDeadline,
                       String availability, String myRegistrationStatus, OffsetDateTime serverTime) {}
    public record Page(List<Card> items, int page, int pageSize, long total) {}
    public record Detail(@JsonUnwrapped Card activity, String descriptionHtml, String summaryHtml,
                         OffsetDateTime summaryUpdatedAt) {}
    private final ActivityBrowseStore db;
    private final ParticipationService accounts;

    public ActivityBrowseService(ActivityBrowseStore db, ParticipationService accounts) {
        this.db = db;
        this.accounts = accounts;
    }

    private Long volunteer(Identity identity) {
        if (identity == null) return null;
        var user = accounts.require(identity, null, false);
        return "VOLUNTEER".equals(user.role()) ? user.id() : null;
    }

    static Card card(ActivityBrowseStore.Row row) {
        var now = row.serverTime();
        String state = !now.isBefore(row.endTime()) ? "ENDED"
                : !now.isBefore(row.startTime()) ? "ONGOING"
                : !now.isBefore(row.registrationDeadline()) ? "CLOSED"
                : row.registeredCount() >= row.capacity() ? "FULL" : "OPEN";
        var zone = ZoneOffset.ofHours(8);
        return new Card(row.id(), row.effectiveVersionId(), row.title(), row.category(), row.location(),
                row.organizationDisplayName(), row.capacity(), row.registeredCount(),
                Math.max(0, row.capacity() - row.registeredCount()), row.startTime().atOffset(zone),
                row.endTime().atOffset(zone), row.registrationDeadline().atOffset(zone), state,
                row.myRegistrationStatus(), now.atOffset(zone));
    }

    @Transactional
    public Page list(Identity identity, String keyword, String category, LocalDate start, LocalDate end,
                     int page, int size) {
        if (page < 1 || size < 1 || size > 100 || (keyword != null && keyword.length() > 100)
                || (category != null && category.length() > 50) || (start != null && end != null && start.isAfter(end))
                || (start != null && (start.getYear() < 1000 || start.getYear() > 9999)) || (end != null && (end.getYear() < 1000
                || end.getYear() >= 9999))) throw Problem.invalid();
        Long user = volunteer(identity);
        var filter = new ActivityBrowseStore.Filter(keyword == null || keyword.isBlank() ? null : keyword.strip(),
                category == null || category.isBlank() ? null : category.strip(),
                start == null ? null : start.atStartOfDay(), end == null ? null : end.plusDays(1).atStartOfDay());
        long total = db.count(filter);
        List<Card> rows = db.rows(filter, null, user, size, (page - 1L) * size).stream()
                .map(ActivityBrowseService::card).toList();
        return new Page(rows, page, size, total);
    }

    @Transactional
    public Detail detail(Identity identity, long id) {
        if (id < 1) throw Problem.invalid();
        var rows = db.rows(new ActivityBrowseStore.Filter(null, null, null, null), id, volunteer(identity), 1, 0);
        if (rows.isEmpty()) throw Problem.missing();
        var row = rows.get(0);
        String summary = ActivityMarkup.summary(row.summaryHtml());
        return new Detail(card(row), ActivityMarkup.clean(row.descriptionHtml()), summary,
                summary == null || row.summaryUpdatedAt() == null ? null
                        : row.summaryUpdatedAt().atOffset(ZoneOffset.ofHours(8)));
    }
}
