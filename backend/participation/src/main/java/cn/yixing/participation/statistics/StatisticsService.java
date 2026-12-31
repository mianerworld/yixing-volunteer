package cn.yixing.participation.statistics;

import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import cn.yixing.participation.statistics.StatisticsStore.ServiceRow;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;

@Service
public class StatisticsService {
    public record Page<T>(List<T> items, int page, int pageSize, int total) {}
    public record TimelineRow(long activityId, String activityTitle, String organizationDisplayName,
                              String endTime, int minutes, String content) {}
    public record Timeline(int totalMinutes, int participationCount, Page<TimelineRow> records) {}
    public record RankingRow(int rank, String displayName, int totalMinutes, int participationCount) {}
    public record Ranking(String period, String month, List<RankingRow> items) {}
    public record MonthRow(String month, int totalMinutes) {}
    public record CategoryRow(String category, int totalMinutes) {}
    public record Detail(long activityId, int totalMinutes) {}
    public record Dashboard(int totalMinutes, int volunteerCount, int participationCount,
                            int activityCount, List<MonthRow> monthlyTrend, List<CategoryRow> categories,
                            Page<Detail> details) {}

    private final StatisticsStore store;
    private final ParticipationService accounts;

    public StatisticsService(StatisticsStore store, ParticipationService accounts) {
        this.store = store;
        this.accounts = accounts;
    }

    private static void page(int page, int size) {
        if (page < 1 || size < 1 || size > 100) throw Problem.invalid();
    }

    private static <T> Page<T> slice(List<T> values, int page, int size) {
        int from = (int) Math.min(values.size(), (page - 1L) * size);
        return new Page<>(values.subList(from, Math.min(values.size(), from + size)), page, size, values.size());
    }

    private static String endTime(LocalDateTime value) {
        return value.atOffset(ZoneOffset.ofHours(8)).toString();
    }

    public Timeline timeline(Identity identity, int page, int size) {
        page(page, size);
        Account account = accounts.require(identity, "VOLUNTEER", false);
        List<ServiceRow> mine = store.rows(account.id(), null);
        List<TimelineRow> records = mine.stream().map(row -> new TimelineRow(row.activityId(),
                row.activityTitle(), row.organizationName(), endTime(row.endTime()), row.minutes(),
                row.content())).toList();
        return new Timeline(mine.stream().mapToInt(ServiceRow::minutes).sum(), mine.size(),
                slice(records, page, size));
    }

    public Ranking ranking(String period, String month) {
        YearMonth target = null;
        if ("MONTH".equals(period)) {
            try {
                target = YearMonth.parse(month);
            } catch (RuntimeException error) {
                throw Problem.invalid();
            }
        } else if (!"ALL".equals(period) || month != null) {
            throw Problem.invalid();
        }
        Map<Long, int[]> sums = new HashMap<>();
        Map<Long, String> names = new HashMap<>();
        for (ServiceRow row : store.rows(null, null)) {
            if (target != null && !YearMonth.from(row.endTime()).equals(target)) continue;
            sums.computeIfAbsent(row.volunteerId(), id -> new int[2]);
            sums.get(row.volunteerId())[0] += row.minutes();
            sums.get(row.volunteerId())[1]++;
            names.put(row.volunteerId(), row.displayName());
        }
        List<Long> ids = new ArrayList<>(sums.keySet());
        ids.sort(Comparator.<Long>comparingInt(id -> sums.get(id)[0]).reversed()
                .thenComparing(Comparator.<Long>comparingInt(id -> sums.get(id)[1]).reversed())
                .thenComparingLong(Long::longValue));
        List<RankingRow> result = new ArrayList<>();
        int rank = 0;
        for (int index = 0; index < Math.min(100, ids.size()); index++) {
            long id = ids.get(index);
            int[] value = sums.get(id);
            if (index == 0 || value[0] != sums.get(ids.get(index - 1))[0]
                    || value[1] != sums.get(ids.get(index - 1))[1]) rank = index + 1;
            String name = names.get(id);
            String clean = name == null ? "" : name.strip();
            result.add(new RankingRow(rank, clean.codePointCount(0, clean.length()) <= 1 ? "***"
                    : clean.substring(0, clean.offsetByCodePoints(0, 1)) + "**", value[0], value[1]));
        }
        return new Ranking(period, month, result);
    }

    public Dashboard dashboard(Identity identity, LocalDate start, LocalDate end, String category,
                               Long activityId, Long organizationId, int page, int size) {
        page(page, size);
        if ((start != null && end != null && start.isAfter(end))
                || (activityId != null && activityId < 1)
                || (organizationId != null && organizationId < 1)) throw Problem.invalid();
        Account user = accounts.require(identity, null, false);
        if (!"ADMIN".equals(user.role()) && !"ORGANIZATION".equals(user.role())) throw Problem.forbidden();
        if ("ORGANIZATION".equals(user.role())
                && !"APPROVED".equals(user.verificationStatus())) throw Problem.forbidden();
        if ("ORGANIZATION".equals(user.role()) && organizationId != null
                && organizationId != user.id()) throw Problem.forbidden();
        if ("ORGANIZATION".equals(user.role()) && activityId != null) {
            Long activityOwner = store.owner(activityId);
            if (activityOwner == null) throw Problem.missing();
            if (activityOwner != user.id()) throw Problem.forbidden();
        }
        Long owner = "ORGANIZATION".equals(user.role()) ? Long.valueOf(user.id()) : organizationId;
        List<ServiceRow> rows = store.rows(null, owner).stream().filter(row ->
                (activityId == null || row.activityId() == activityId)
                && (category == null || category.isBlank() || category.equals(row.category()))
                && (start == null || !row.endTime().toLocalDate().isBefore(start))
                && (end == null || !row.endTime().toLocalDate().isAfter(end))).toList();
        Set<Long> volunteers = new HashSet<>();
        Set<Long> activities = new HashSet<>();
        Map<String, Integer> months = new LinkedHashMap<>();
        Map<String, Integer> categories = new LinkedHashMap<>();
        Map<Long, Integer> details = new LinkedHashMap<>();
        int minutes = 0;
        for (ServiceRow row : rows) {
            minutes += row.minutes();
            volunteers.add(row.volunteerId());
            activities.add(row.activityId());
            months.merge(YearMonth.from(row.endTime()).toString(), row.minutes(), Integer::sum);
            categories.merge(row.category(), row.minutes(), Integer::sum);
            details.merge(row.activityId(), row.minutes(), Integer::sum);
        }
        List<MonthRow> trend = months.entrySet().stream().sorted(Map.Entry.comparingByKey())
                .map(e -> new MonthRow(e.getKey(), e.getValue())).toList();
        List<CategoryRow> bars = categories.entrySet().stream().sorted(Map.Entry.comparingByKey())
                .map(e -> new CategoryRow(e.getKey(), e.getValue())).toList();
        List<Detail> lines = details.entrySet().stream().map(e -> new Detail(e.getKey(), e.getValue())).toList();
        return new Dashboard(minutes, volunteers.size(), rows.size(), activities.size(), trend, bars,
                slice(lines, page, size));
    }
}
