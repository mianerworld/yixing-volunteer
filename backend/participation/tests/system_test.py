"""Run against a freshly seeded, isolated *_test database and loopback API."""
import json
import math
import os
import statistics
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.client import HTTPConnection
from urllib.parse import quote

import jwt
import pymysql

env = os.environ
if not __debug__ or not env["DB_NAME"].endswith("_test"):
    raise SystemExit("需要启用断言并配置独立的 *_test 数据库")


def connect():
    return pymysql.connect(host="127.0.0.1", port=int(env.get("DB_PORT", 3306)),
                           user=env["DB_USER"], password=env["DB_PASSWORD"],
                           database=env["DB_NAME"], autocommit=True, ssl={"check_hostname": False})


db = connect()
cur = db.cursor()


def sql(statement, args=()):
    cur.execute(statement, args or None)
    return cur.fetchone()


def call(user, path, expected, body=None, method="POST"):
    headers = {"Content-Type": "application/json"}
    if user:
        claims = {"sub": str(user), "iat": int(time.time()), "exp": int(time.time()) + 300,
                  "iss": "yixing", "aud": "yixing-web", "ver": 0}
        headers["Authorization"] = "Bearer " + jwt.encode(claims, env["JWT_SECRET"], algorithm="HS256")
    client = HTTPConnection("127.0.0.1", int(env.get("API_PORT", 8080)), timeout=20)
    try:
        client.request(method, "/api/" + path, json.dumps(body) if body else None, headers)
        response = client.getresponse()
        payload = json.load(response)
        assert response.status in expected, (path, response.status, payload.get("code"))
        return response.status, payload
    finally:
        client.close()


def counts(activity):
    return sql("""SELECT a.registered_count,COUNT(r.id),COUNT(DISTINCT r.volunteer_id)
                  FROM activity a LEFT JOIN registration r ON r.activity_id=a.id
                  WHERE a.id=%s GROUP BY a.id""", (activity,))


def race(users, path, body=None):
    barrier = threading.Barrier(len(users), timeout=15)

    def worker(user):
        barrier.wait()
        start = time.perf_counter()
        status, payload = call(user, path, (201, 409), body)
        return status, payload["code"], start, time.perf_counter()

    with ThreadPoolExecutor(max_workers=len(users)) as pool:
        result = list(pool.map(worker, users))
    elapsed = max(r[3] for r in result) - min(r[2] for r in result)
    times = sorted(1000 * (r[3] - r[2]) for r in result)
    metrics = dict(concurrency=len(users), mean_ms=round(statistics.mean(times), 2),
                   p90_ms=round(times[math.ceil(len(times) * .9) - 1], 2),
                   requests_per_second=round(len(users) / elapsed, 2),
                   http_201=sum(r[0] == 201 for r in result), http_409=sum(r[0] == 409 for r in result),
                   codes=dict(Counter(r[1] for r in result)))
    return metrics


def booking_test(activity, users, expected, reason):
    metrics = race(users, f"activities/{activity}/registrations")
    actual = counts(activity)
    print(json.dumps(dict(activity=activity, sql_counts=actual, **metrics)))
    assert metrics["http_201"] == expected and metrics["http_409"] == len(users) - expected
    assert metrics["codes"] == {"OK": expected, reason: len(users) - expected}
    assert actual == (expected,) * 3


def prepare():
    assert sql("SELECT COUNT(*) FROM activity")[0] == 3, "请使用全新测试库"
    assert sql("SELECT SUM(minutes) FROM service_record")[0] == 210
    assert call(11, "users/me", (200,), method="GET")[1]["data"]["username"] == "vol_a"
    for uid in range(1001, 1101):
        cur.execute("""INSERT INTO user_account(id,username,password_hash,display_name,role,verification_status)
                       VALUES (%s,%s,'!','测试志愿者','VOLUNTEER','APPROVED')""", (uid, f"test_{uid}"))
        cur.execute("INSERT INTO volunteer_profile VALUES (%s,'虚构姓名',%s)", (uid, f"TEST-{uid}"))
    for aid, capacity in [(201, 20), (202, 100), (203, 1), (204, 5), (205, 5)]:
        sql("INSERT INTO activity(id,organization_id) VALUES (%s,21)", (aid,))
        sql("""INSERT INTO activity_version(id,activity_id,version_no,title,location,category,
               description_html,capacity,registration_deadline,start_time,end_time)
               VALUES (%s,%s,1,'测试场','测试地点','测试','',%s,
               NOW()+INTERVAL 1 DAY,NOW()+INTERVAL 2 DAY,NOW()+INTERVAL 3 DAY)""",
            (aid + 2000, aid, capacity))
        if aid != 205:
            sql("UPDATE activity SET effective_version_id=%s WHERE id=%s", (aid + 2000, aid))


def constraints_and_versions():
    for statement in [
        "INSERT INTO registration(activity_id,volunteer_id) VALUES (101,11)",
        """INSERT INTO service_record(registration_id,minutes,content,confirmed_by)
           VALUES (498,1,'重复',21)""",
        """INSERT INTO activity_review_application(activity_id,candidate_version_id,expires_at)
           SELECT 103,id,end_time FROM activity_version WHERE id=1005""",
    ]:
        db.begin()
        try:
            if "application" in statement:
                sql("""INSERT INTO activity_version(id,activity_id,version_no,title,location,category,
                       description_html,capacity,registration_deadline,start_time,end_time)
                       SELECT 1005,103,3,title,location,category,description_html,capacity,
                       registration_deadline,start_time,end_time FROM activity_version WHERE id=1004""")
            try:
                sql(statement)
            except pymysql.IntegrityError as error:
                assert error.args[0] == 1062
            else:
                raise AssertionError("missing unique constraint")
        finally:
            db.rollback()

    # Simulate B's decision transaction, leaving all seed data untouched.
    db.begin()
    try:
        sql("SELECT id FROM activity WHERE id=103 FOR UPDATE")
        sql("INSERT INTO registration(activity_id,volunteer_id) VALUES (103,11)")
        sql("UPDATE activity SET registered_count=1 WHERE id=103")
        current = """SELECT title,location FROM activity a JOIN activity_version v
                     ON v.id=a.effective_version_id WHERE a.id=103"""
        assert sql(current) == ("校园公益集市", "图书馆")
        sql("SAVEPOINT pending")
        sql("""UPDATE activity_review_application SET status='REJECTED',reason='示例驳回',
               reviewer_id=1,decided_at=NOW() WHERE candidate_version_id=1004""")
        assert sql(current) == ("校园公益集市", "图书馆")
        sql("ROLLBACK TO SAVEPOINT pending")
        sql("""UPDATE activity_review_application SET status='APPROVED',reviewer_id=1,
               decided_at=NOW() WHERE candidate_version_id=1004""")
        sql("UPDATE activity SET effective_version_id=1004 WHERE id=103")
        assert sql(current) == ("校园公益义卖", "体育馆")
        assert counts(103) == (1, 1, 1)
    finally:
        db.rollback()
    print("T02-2 SQL: original -> rejected / approved, stable registration; 3 unique keys PASS")


def draft_lifecycle():
    # SQL contract for #18. Two sessions compete for the first edit after approval.
    copy_version = """INSERT INTO activity_version
        (activity_id,version_no,base_version_id,source_version_id,edit_state,title,
         location,category,description_html,capacity,registration_deadline,start_time,end_time)
        SELECT activity_id,%s,2201,id,'DRAFT',title,location,category,description_html,
               capacity,registration_deadline,start_time,end_time
        FROM activity_version WHERE id=%s AND activity_id=201 AND edit_state='FROZEN'"""
    lock = "SELECT effective_version_id,draft_version_id FROM activity WHERE id=201 FOR UPDATE"
    point = "UPDATE activity SET draft_version_id=%s WHERE id=201"
    barrier = threading.Barrier(2, timeout=10)

    def create():
        with connect() as session, session.cursor() as c:
            barrier.wait()
            session.begin()
            c.execute(lock)
            if c.fetchone() != (2201, None):
                session.rollback()
                return None
            c.execute(copy_version, (2, 2201))
            version = c.lastrowid
            c.execute(point, (version,))
            session.commit()
            return version

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _: create(), range(2)))
    assert results.count(None) == 1
    draft = next(v for v in results if v is not None)
    patch = """UPDATE activity_version v JOIN activity a ON a.id=v.activity_id
               SET v.title='修订标题',v.draft_revision=v.draft_revision+1
               WHERE a.id=201 AND a.draft_version_id=v.id AND v.id=%s
               AND v.edit_state='DRAFT' AND v.draft_revision=%s
               AND v.base_version_id <=> a.effective_version_id AND v.base_version_id=2201"""

    def submit(version):
        assert cur.execute("UPDATE activity SET draft_version_id=NULL WHERE id=201 AND draft_version_id=%s",
                           (version,)) == 1
        assert cur.execute("""UPDATE activity_version SET edit_state='FROZEN'
                              WHERE id=%s AND draft_revision=2 AND edit_state='DRAFT'""", (version,)) == 1
        sql("""INSERT INTO activity_review_application(activity_id,candidate_version_id,expires_at)
               SELECT activity_id,id,end_time FROM activity_version WHERE id=%s""", (version,))

    db.begin()
    try:
        assert sql(lock) == (2201, draft)
        try:
            sql(copy_version, (3, 2201))
        except pymysql.IntegrityError as error:
            assert error.args[0] == 1062
        else:
            raise AssertionError("duplicate draft")
        assert cur.execute(patch, (draft, 1)) == 1
        assert cur.execute(patch, (draft, 1)) == 0
        submit(draft)
        assert cur.execute(patch, (draft, 2)) == 0
        sql("""UPDATE activity_review_application SET status='REJECTED',reason='需修订',
               reviewer_id=1,decided_at=NOW() WHERE candidate_version_id=%s""", (draft,))
        sql(copy_version, (3, draft))
        retry = cur.lastrowid
        sql(point, (retry,))
        assert sql(lock) == (2201, retry)
        assert sql("""SELECT source_version_id,base_version_id,draft_revision,title
                      FROM activity_version WHERE id=%s""", (retry,)) == (draft, 2201, 1, "修订标题")
        assert cur.execute(patch, (retry, 1)) == 1
        submit(retry)
        assert sql(lock) == (2201, None)
        assert sql("""SELECT status FROM activity_review_application
                      WHERE candidate_version_id=%s""", (retry,)) == ("PENDING",)
        assert sql("SELECT title FROM activity_version WHERE id=2201") == ("测试场",)
        assert sql("SELECT edit_state,draft_revision FROM activity_version WHERE id=%s",
                   (draft,)) == ("FROZEN", 2)
    finally:
        db.rollback()
    print("I10 SQL: concurrent draft, unique draft, stale PATCH, freeze and rejected copy PASS")


def get(user, path):
    return call(user, path, (200,), method="GET")[1]["data"]


def check_statistics(confirmed):
    # #47 returns only months with service records. Both seed activities end last month.
    total, visits, events = (270, 3, 2) if confirmed else (210, 2, 1)
    month = sql("SELECT DATE_FORMAT(end_time,'%Y-%m') FROM activity_version WHERE id=1001")[0]
    dashboard = get(1, "statistics/dashboard?pageSize=1")
    assert (dashboard["totalMinutes"], dashboard["volunteerCount"], dashboard["participationCount"],
            dashboard["activityCount"]) == (total, 2, visits, events)
    assert dashboard["monthlyTrend"] == [{"month": month, "totalMinutes": total}]
    assert dashboard["categories"] == [{"category": "公益阅读", "totalMinutes": total}]
    assert dashboard["details"]["total"] == events and len(dashboard["details"]["items"]) == 1
    # Compare the admin filter with each organization's own dashboard, including empty results.
    for owner, metrics, rows in (
        (21, (210, 2, 2, 1), [(101, 210)]),
        (22, (60, 1, 1, 1) if confirmed else (0, 0, 0, 0), [(102, 60)] if confirmed else []),
    ):
        filtered = get(1, f"statistics/dashboard?organizationId={owner}")
        scoped = get(owner, "statistics/dashboard")
        for view in (filtered, scoped):
            actual = (view["totalMinutes"], view["volunteerCount"],
                      view["participationCount"], view["activityCount"])
            assert actual == metrics, (owner, actual)
            details = view["details"]
            items = [(row["activityId"], row["totalMinutes"]) for row in details["items"]]
            assert details["total"] == len(rows) and items == rows, (owner, details)
        print(f"T06 confirmed={confirmed} admin filter + org {owner}: "
              f"minutes/people/visits/events={metrics}, activity/minutes={rows} PASS")
    timeline = get(11, "users/me/timeline")
    assert (timeline["totalMinutes"], timeline["participationCount"]) == (total - 90, visits - 1)
    expected = [(102, 60, "绘本导读"), (101, 120, "图书归架")]
    assert [(r["activityId"], r["minutes"], r["content"])
            for r in timeline["records"]["items"]] == expected[-events:]
    assert get(13, "users/me/timeline")["records"]["total"] == 0
    for period in ("ALL", "MONTH&month=" + month):
        ranking = get(None, "rankings?period=" + period)["items"]
        assert [(r["rank"], r["totalMinutes"], r["participationCount"]) for r in ranking] == [
            (1, total - 90, visits - 1), (2, 90, 1)]
    print(f"P04 HTTP: {total} min, 2 volunteers, {visits} visits, {events} activities; "
          f"timeline {total - 90}, rankings and scoped dashboards PASS")


def check_personal_and_roster(activity, rid, state, minutes=None):
    mine = get(11, f"users/me/registrations/{rid}")
    assert (mine["activityId"], mine["status"], mine.get("minutes")) == (activity, state, minutes)
    assert mine["registeredAt"] and mine["startTime"] and mine["endTime"] and mine["location"]
    assert not {"name", "studentNumber", "proofId", "passwordHash"}.intersection(mine)
    handled = mine.pop("handledAt", None)
    if state in ("CONFIRMED", "ABSENT"):
        expected = sql("SELECT handled_at FROM registration WHERE id=%s", (rid,))[0]
        assert handled == expected.isoformat(timespec="seconds") + "+08:00"
    else:
        assert handled is None
    if minutes is None:
        assert mine.get("content") is None
    else:
        assert mine["content"] == "绘本导读"
    if env.get("CHECK_STATS") == "1":
        timeline = get(11, "users/me/timeline")
        entries = [(r["minutes"], r["content"]) for r in timeline["records"]["items"]
                   if r["activityId"] == activity]
        assert entries == ([(minutes, mine["content"])] if state == "CONFIRMED" else [])
    page = get(11, "users/me/registrations?status=" + state)
    assert [r for r in page["items"] if r["id"] == rid] == [mine]
    owner = 22 if activity == 102 else 21
    roster = get(owner, f"activities/{activity}/registrations?status={state}&keyword=" + quote("甲"))
    assert roster["total"] == 1
    assert [(r["id"], r["status"]) for r in roster["items"]] == [(rid, state)]
    print(f"T04: activity {activity} personal detail, filtered list and roster {state} PASS")


def check_booking_lifecycle(rid):
    check_personal_and_roster(203, rid, "UPCOMING")
    if env.get("CHECK_BROWSE") == "1":
        for row in (get(11, "activities/203"), next(r for r in get(11, "activities")["items"]
                                                    if r["id"] == 203)):
            assert (row["remainingCapacity"], row["availability"], row["myRegistrationStatus"]) == (
                0, "FULL", "REGISTERED")
        print("B1 HTTP: public list and detail reflect last seat PASS")
    # Advance only the disposable fixture without waiting for wall-clock time.
    sql("""UPDATE activity_version SET registration_deadline=NOW()-INTERVAL 2 HOUR,
           start_time=NOW()-INTERVAL 1 HOUR,end_time=NOW()+INTERVAL 1 HOUR WHERE id=2203""")
    check_personal_and_roster(203, rid, "ONGOING")
    sql("UPDATE activity_version SET end_time=NOW()-INTERVAL 1 MINUTE WHERE id=2203")
    check_personal_and_roster(203, rid, "PENDING")
    call(21, f"registrations/{rid}/confirmation", (200,), {"attendance": "ABSENT"})
    check_personal_and_roster(203, rid, "ABSENT")
    assert sql("SELECT COUNT(*) FROM service_record WHERE registration_id=%s", (rid,)) == (0,)


def functional():
    for user, expected in [(None, 401), (21, 403), (12, 404)]:
        call(user, "users/me/registrations/501", (expected,), method="GET")
    call(11, "users/me/registrations/999999", (404,), method="GET")
    assert all(row["id"] != 501 for row in get(12, "users/me/registrations")["items"])
    check_personal_and_roster(102, 501, "PENDING")
    if env.get("CHECK_STATS") == "1":
        check_statistics(False)
    path = "registrations/501/confirmation"
    present = dict(attendance="PRESENT", minutes=60, content="绘本导读")
    call(None, path, (401,), present)
    for user in [1, 21, 11]:
        call(user, path, (403,), present)
    call(22, "registrations/999999/confirmation", (404,), present)
    for minutes in (0, 121, 1.5, "1"):
        call(22, path, (400,), dict(present, minutes=minutes))
    call(22, path, (400,), dict(present, content="  "))
    assert sql("SELECT COUNT(*) FROM service_record WHERE registration_id=501") == (0,)
    call(22, path, (201,), present)
    call(22, path, (409,), present)
    assert sql("""SELECT SUM(minutes),COUNT(DISTINCT volunteer_id),COUNT(*)
                  FROM service_record JOIN registration ON registration_id=registration.id""") == (270, 2, 3)
    print("T05/P04: 210 -> 270 min, 2 volunteers, 3 visits; 401/403/404/400/409 PASS")
    call(12, "users/me/registrations/501", (404,), method="GET")
    check_personal_and_roster(102, 501, "CONFIRMED", 60)
    if env.get("CHECK_STATS") == "1":
        check_statistics(True)
    roster = "activities/101/registrations"
    call(22, roster, (403,), method="GET")
    all_rows = get(21, roster)
    assert all_rows["total"] == counts(101)[1] == 3
    assert sorted(r["id"] for r in all_rows["items"]) == [498, 499, 500]
    assert get(21, "activities/203/registrations")["total"] == 0
    result = call(21, roster + "?status=ABSENT&keyword=" + quote("丙"), (200,), method="GET")[1]["data"]
    assert result["total"] == 1 and result["items"][0]["id"] == 500
    assert not {"studentNumber", "passwordHash", "proofId", "minutes"}.intersection(result["items"][0])
    call(11, roster, (409,))
    call(11, "activities/205/registrations", (404,))
    sql("UPDATE user_account SET verification_status='PENDING' WHERE id=13")
    call(13, "activities/203/registrations", (403,))
    assert counts(203) == (0, 0, 0)
    row = call(11, "activities/203/registrations", (201,))[1]["data"]
    call(12, "activities/203/registrations", (409,))
    call(21, f"registrations/{row['id']}/confirmation", (409,), present)
    assert counts(203) == (1, 1, 1)
    check_booking_lifecycle(row["id"])
    print("T04/T05: scope, name/status filter, private fields, deadline, unpublished, last seat PASS")

    for uid, minutes in [(1001, 1), (1002, 120), (1003, None), (1004, 60)]:
        sql("INSERT INTO registration(activity_id,volunteer_id) VALUES(101,%s)", (uid,))
        rid = cur.lastrowid
        sql("UPDATE activity SET registered_count=registered_count+1 WHERE id=101")
        endpoint = f"registrations/{rid}/confirmation"
        if minutes is None:
            data = call(21, endpoint, (200,), {"attendance": "ABSENT"})[1]["data"]
            assert data["serviceRecordId"] is None
            call(21, endpoint, (409,), present)
            assert sql("SELECT COUNT(*) FROM service_record WHERE registration_id=%s", (rid,)) == (0,)
        elif minutes == 60:
            metrics = race([21] * 50, endpoint, present)
            assert metrics["http_201"] == 1 and metrics["codes"].get("ALREADY_HANDLED") == 49
            print(json.dumps(dict(registration=rid, **metrics)))
        else:
            call(21, endpoint, (201,), dict(present, minutes=minutes))
        if minutes:
            assert sql("""SELECT COUNT(*),SUM(minutes),MAX(confirmed_by) FROM service_record
                          WHERE registration_id=%s""", (rid,)) == (1, minutes, 21)
    print("S1-S6: minutes 1/120, absence, concurrent confirmation PASS")

    # A deliberately incomplete fixture trips the volunteer FK after reserving a seat.
    sql("""INSERT INTO user_account(id,username,password_hash,display_name,role,verification_status)
           VALUES (1101,'missing_profile','!','测试缺档','VOLUNTEER','APPROVED')""")
    call(1101, "activities/204/registrations", (500,))
    assert counts(204) == (0, 0, 0)
    print("B6: forced insert failure -> rollback (0,0,0) PASS")
    # A separate transaction keeps the activity locked past its deadline.
    sql("UPDATE activity_version SET registration_deadline=NOW(6)+INTERVAL 2 SECOND WHERE id=2204")
    db.begin()
    sql("SELECT id FROM activity WHERE id=204 FOR UPDATE")
    with ThreadPoolExecutor(1) as pool:
        request = pool.submit(call, 11, "activities/204/registrations", (409,))
        time.sleep(2.2)
        db.commit()
        assert request.result()[1]["code"] == "CLOSED"
    assert counts(204) == (0, 0, 0)
    print("B4: lock wait across deadline -> 409 (0,0,0) PASS")


if __name__ == "__main__":
    print(datetime.now().astimezone().isoformat(), "MySQL", sql("SELECT VERSION()")[0])
    sql("SET time_zone='+08:00'")
    prepare()
    constraints_and_versions()
    draft_lifecycle()
    functional()
    booking_test(201, list(range(1001, 1101)), 20, "FULL")
    booking_test(202, [1001] * 50, 1, "ALREADY_REGISTERED")
    print("PASS")
    db.close()
