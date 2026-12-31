import cn.edu.hebut.yixing.auth.Account;
import cn.edu.hebut.yixing.auth.JwtService;
import cn.edu.hebut.yixing.security.UserRole;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.DriverManager;

/** Launched only by local.sh auth-test against a newly seeded disposable database. */
public class AuthFlow {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final HttpClient HTTP = HttpClient.newHttpClient();
    private static final JwtService ISSUER = new JwtService(System.getenv("JWT_SECRET_BASE64"),
            300, "yixing", "yixing-web");

    private static String issue(long id, UserRole role, long version) {
        return ISSUER.issue(new Account(id, "fixture", "!", "测试", role, "ACTIVE", version, "APPROVED"));
    }

    private static JsonNode call(String token, String path, int expected, String body) throws Exception {
        var uri = URI.create("http://127.0.0.1:" + System.getenv("API_PORT") + "/api/" + path);
        var request = HttpRequest.newBuilder(uri).header("Authorization", "Bearer " + token)
                .timeout(java.time.Duration.ofSeconds(15));
        if (body != null) {
            request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        }
        var response = HTTP.send(request.build(), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != expected) {
            throw new AssertionError(path + " expected " + expected + ", got " + response.statusCode());
        }
        return JSON.readTree(response.body()).required("data");
    }

    private static void check(boolean valid) {
        if (!valid) throw new AssertionError("Unexpected participation data");
    }

    private static void checkBooking(JsonNode activity) {
        check(activity.required("remainingCapacity").asInt() == 19
                && activity.required("registeredCount").asInt() == 1
                && "REGISTERED".equals(activity.path("myRegistrationStatus").asText()));
    }

    public static void main(String[] args) throws Exception {
        if (!"yixing_c_test".equals(System.getenv("DB_NAME")) || !"yxc".equals(System.getenv("DB_USER"))) {
            throw new IllegalStateException("Run only with local.sh auth-test");
        }
        String volunteer = issue(11, UserRole.VOLUNTEER, 0);
        String other = issue(12, UserRole.VOLUNTEER, 0);
        String owner = issue(21, UserRole.ORGANIZATION, 0);
        String secondOwner = issue(22, UserRole.ORGANIZATION, 0);
        String roster = "activities/103/registrations";
        String mine = "users/me/registrations";
        call(owner, mine, 403, null);
        call(volunteer, "activities/102/registrations", 403, null);
        long id = call(volunteer, roster, 201, "{}").required("id").asLong();
        call(volunteer, roster, 409, "{}");
        if ("1".equals(System.getenv("CHECK_BROWSE"))) {
            JsonNode card = call(volunteer, "activities/103", 200, null);
            checkBooking(card);
            JsonNode items = call(volunteer, "activities", 200, null).required("items");
            int matches = 0;
            for (var item : items) {
                if (item.required("id").asLong() == 103) {
                    checkBooking(item);
                    matches++;
                }
            }
            check(matches == 1);
            System.out.println("#27 activity list and detail: 19 seats left, REGISTERED PASS");
        }
        String detail = mine + "/" + id;
        check("UPCOMING".equals(call(volunteer, detail, 200, null).path("status").asText()));
        JsonNode page = call(volunteer, mine + "?status=UPCOMING", 200, null);
        check(page.path("total").asInt() == 1 && page.at("/items/0/id").asLong() == id);
        call(other, detail, 404, null);
        call(secondOwner, roster, 403, null);
        JsonNode rows = call(owner, roster, 200, null);
        check(rows.path("total").asInt() == 1 && rows.at("/items/0/id").asLong() == id);
        System.out.println("#27-29 registration, duplicate, private detail, owner roster PASS");

        String confirm = "registrations/501/confirmation";
        String service = "{\"attendance\":\"PRESENT\",\"minutes\":60,\"content\":\"绘本导读\"}";
        call(owner, confirm, 403, service);
        call(secondOwner, confirm, 201, service);
        call(secondOwner, confirm, 409, service);
        var confirmed = call(secondOwner, "activities/102/registrations?status=CONFIRMED", 200, null);
        check(confirmed.path("total").asInt() == 1 && confirmed.at("/items/0/id").asLong() == 501);
        JsonNode record = call(volunteer, mine + "/501", 200, null);
        check(record.path("minutes").asInt() == 60 && "CONFIRMED".equals(record.path("status").asText()));
        check("绘本导读".equals(record.path("content").asText()));
        check(record.required("handledAt").asText().endsWith("+08:00"));
        if ("1".equals(System.getenv("CHECK_STATS"))) {
            String admin = issue(1, UserRole.ADMIN, 0);
            var summary = call(admin, "statistics/dashboard", 200, null);
            check(summary.path("totalMinutes").asInt() == 270 && summary.path("volunteerCount").asInt() == 2
                    && summary.path("participationCount").asInt() == 3 && summary.path("activityCount").asInt() == 2);
            check(call(secondOwner, "statistics/dashboard", 200, null).path("totalMinutes").asInt() == 60);
            check(call(volunteer, "users/me/timeline", 200, null).path("totalMinutes").asInt() == 180);
            check(call(volunteer, "rankings", 200, null).at("/items/0/totalMinutes").asInt() == 180);
            System.out.println("#30 statistics: 270 min, 2 volunteers, 3 visits, 2 activities PASS");
        }
        System.out.println("#30 ownership, confirmation, replay, volunteer readback PASS");

        String url = "jdbc:mysql://127.0.0.1:" + System.getenv("DB_PORT") + "/yixing_c_test?sslMode=REQUIRED";
        try (var db = DriverManager.getConnection(url, "yxc", System.getenv("DB_PASSWORD"));
             var statement = db.createStatement()) {
            check(statement.executeUpdate("UPDATE user_account SET status='DISABLED',token_version=token_version+1 "
                    + "WHERE id=11 AND token_version=0") == 1);
            call(volunteer, detail, 403, null);
            check(statement.executeUpdate("UPDATE user_account SET status='ACTIVE' WHERE id=11") == 1);
            call(volunteer, detail, 401, null);
            call(issue(11, UserRole.VOLUNTEER, 1), detail, 200, null);
        }
        System.out.println("#11 issuer -> participation: role, disabled, stale and renewed sessions PASS");
    }
}
