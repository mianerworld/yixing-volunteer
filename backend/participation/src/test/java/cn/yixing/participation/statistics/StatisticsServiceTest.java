package cn.yixing.participation.statistics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import cn.yixing.participation.mapper.ParticipationMapper.Account;
import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import cn.yixing.participation.statistics.StatisticsStore.ServiceRow;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class StatisticsServiceTest {
    private final StatisticsStore store = mock(StatisticsStore.class);
    private final ParticipationService accounts = mock(ParticipationService.class);
    private final StatisticsService service = new StatisticsService(store, accounts);
    private final Identity volunteer = new Identity(11, 0);
    private final Identity organization = new Identity(21, 0);
    private final Identity admin = new Identity(1, 0);

    private static ServiceRow row(long user, long event, long owner, String date, int minutes) {
        return new ServiceRow(user, user == 11 ? "志愿者甲" : "志愿者乙", event, "活动", "青协", owner,
                "公益阅读", LocalDateTime.parse(date), minutes, "服务内容");
    }

    @BeforeEach
    void data() {
        List<ServiceRow> all = List.of(row(11, 102, 22, "2027-03-12T16:00:00", 60),
                row(11, 101, 21, "2027-02-20T11:00:00", 120),
                row(12, 101, 21, "2027-02-20T11:00:00", 90));
        when(store.rows(null, null)).thenReturn(all);
        when(store.rows(11L, null)).thenReturn(all.subList(0, 2));
        when(store.rows(null, 21L)).thenReturn(all.subList(1, 3));
        when(store.owner(101L)).thenReturn(21L);
        when(store.owner(102L)).thenReturn(22L);
        when(accounts.require(volunteer, "VOLUNTEER", false))
                .thenReturn(new Account(11, "a", "甲", "VOLUNTEER", "ACTIVE", "APPROVED", 0));
        when(accounts.require(organization, null, false))
                .thenReturn(new Account(21, "o", "青协", "ORGANIZATION", "ACTIVE", "APPROVED", 0));
        when(accounts.require(admin, null, false))
                .thenReturn(new Account(1, "ad", "管理员", "ADMIN", "ACTIVE", "UNSUBMITTED", 0));
    }

    @Test
    void timelineOnlyContainsCurrentVolunteerAndSortsNewestFirst() {
        var result = service.timeline(volunteer, 1, 1);
        assertThat(result.totalMinutes()).isEqualTo(180);
        assertThat(result.participationCount()).isEqualTo(2);
        assertThat(result.records().items()).extracting(StatisticsService.TimelineRow::activityId)
                .containsExactly(102L);
        assertThat(service.timeline(volunteer, 2, 1).records().items()).extracting(
                StatisticsService.TimelineRow::activityId).containsExactly(101L);
    }

    @Test
    void rankingUsesEndMonthAndParallelRanksWithoutPrivateFields() {
        var february = service.ranking("MONTH", "2027-02");
        assertThat(february.items()).extracting(StatisticsService.RankingRow::totalMinutes)
                .containsExactly(120, 90);
        assertThat(february.items().get(0).displayName()).isEqualTo("志**");
        assertThat(service.ranking("MONTH", "2027-01").items()).isEmpty();
        when(store.rows(null, null)).thenReturn(List.of(row(11, 101, 21, "2027-02-20T11:00:00", 90),
                row(12, 101, 21, "2027-02-20T11:00:00", 90)));
        assertThat(service.ranking("ALL", null).items()).extracting(StatisticsService.RankingRow::rank)
                .containsExactly(1, 1);
    }

    @Test
    void rankingHidesSingleCharacterAndEmojiNames() {
        when(store.rows(null, null)).thenReturn(List.of(
                new ServiceRow(11, " 甲 ", 101, "活动", "青协", 21, "公益阅读",
                        LocalDateTime.parse("2027-02-20T11:00:00"), 90, "内容"),
                new ServiceRow(12, "😀", 101, "活动", "青协", 21, "公益阅读",
                        LocalDateTime.parse("2027-02-20T11:00:00"), 60, "内容")));
        assertThat(service.ranking("ALL", null).items()).extracting(StatisticsService.RankingRow::displayName)
                .containsExactly("***", "***");
    }

    @Test
    void dashboardScopesOrganizationAndCountsPeopleVisitsAndActivities() {
        var all = service.dashboard(admin, null, null, null, null, null, 1, 20);
        assertThat(all.totalMinutes()).isEqualTo(270);
        assertThat(all.volunteerCount()).isEqualTo(2);
        assertThat(all.participationCount()).isEqualTo(3);
        assertThat(all.activityCount()).isEqualTo(2);
        var own = service.dashboard(organization, null, null, null, null, null, 1, 20);
        assertThat(own.totalMinutes()).isEqualTo(210);
        assertThat(own.participationCount()).isEqualTo(2);
        assertThat(own.activityCount()).isEqualTo(1);
        assertThatThrownBy(() -> service.dashboard(organization, null, null, null, null, 22L, 1, 20))
                .isInstanceOf(Problem.class);
        assertThatThrownBy(() -> service.dashboard(organization, null, null, null, 102L, null, 1, 20))
                .isInstanceOf(Problem.class);
        assertThat(service.dashboard(organization, null, null, null, 101L, null, 1, 20)
                .totalMinutes()).isEqualTo(210);
        assertThat(service.dashboard(admin, LocalDate.parse("2027-04-01"), null, null,
                null, null, 1, 20).totalMinutes()).isZero();
    }

    @Test
    void dashboardRejectsUnverifiedOrganizationsAndInvalidIds() {
        for (String verification : List.of("PENDING", "REJECTED", "UNSUBMITTED")) {
            when(accounts.require(organization, null, false))
                    .thenReturn(new Account(21, "o", "青协", "ORGANIZATION", "ACTIVE", verification, 0));
            assertThatThrownBy(() -> service.dashboard(organization, null, null, null,
                    null, null, 1, 20)).isInstanceOf(Problem.class)
                    .satisfies(error -> assertThat(((Problem) error).status).isEqualTo(403));
        }
        assertThatThrownBy(() -> service.dashboard(admin, null, null, null, 0L, null, 1, 20))
                .isInstanceOf(Problem.class)
                .satisfies(error -> assertThat(((Problem) error).status).isEqualTo(400));
        assertThatThrownBy(() -> service.dashboard(admin, null, null, null, null, -1L, 1, 20))
                .isInstanceOf(Problem.class)
                .satisfies(error -> assertThat(((Problem) error).status).isEqualTo(400));
        assertThat(service.dashboard(admin, null, null, null, 999L, null, 1, 20)
                .totalMinutes()).isZero();
    }
}
