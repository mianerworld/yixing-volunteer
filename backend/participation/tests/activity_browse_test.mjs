// Disposable yixing_b_test fixture only. Start the revised API on loopback 23818 first.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { requireBrowseAccounts } from "./browse_fixture_accounts.mjs";
import { createHmac } from "node:crypto";
const env = JSON.parse(
  readFileSync("D:/Codex/yixing-issue18-test/env.json", "utf8"),
);
assert.equal(env.DB_NAME, "yixing_b_test");
assert.equal(env.DB_HOST, "127.0.0.1");
assert.equal(env.DB_PORT, "23318");
const sql = (text) =>
  execFileSync(
    "C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe",
    [
      "--no-defaults",
      "--host=127.0.0.1",
      "--port=23318",
      "--user=root",
      "--database=yixing_b_test",
      "--batch",
      "--skip-column-names",
    ],
    { input: text, encoding: "utf8" },
  );
requireBrowseAccounts(sql(`SELECT u.id,u.username,u.role,u.status,u.verification_status,u.token_version,COALESCE(p.user_id,0)
  FROM user_account u LEFT JOIN volunteer_profile p ON p.user_id=u.id
  WHERE u.id BETWEEN 2001 AND 2036 ORDER BY u.id;`));
const base = "http://127.0.0.1:23818/api/";
async function call(path, body, token, method = "POST", expected = [200, 201]) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json();
  assert.ok(expected.includes(r.status), `${path} ${r.status} ${j.message}`);
  return j.data;
}
const login = async (username) =>
  (await call("auth/login", { username, password: env.DEMO_PASSWORD }))
    .accessToken;
const owner = await login("org_a"),
  admin = await login("admin_demo"),
  volunteer = await login("vol_a");
const tag = `检索${Date.now()}`;
const fixture = [];
async function submit(id, version, baseVersionId, revision) {
  return call(
    `activities/${id}/review-applications`,
    { candidateVersionId: version, baseVersionId, draftRevision: revision },
    owner,
  );
}
async function approve(id, version, baseVersionId) {
  return call(
    `admin/activity-review-applications/${id}/decision`,
    { candidateVersionId: version, baseVersionId, decision: "APPROVED" },
    admin,
  );
}
for (let i = 1; i <= 12; i++) {
  const day = String(i).padStart(2, "0");
  const created = await call(
    "activities",
    {
      title: `${tag}-${day}`,
      category: "检索验证",
      location: "公园",
      capacity: 2,
      startTime: `2031-01-${day}T09:00:00+08:00`,
      endTime: `2031-01-${day}T11:00:00+08:00`,
      registrationDeadline: `2031-01-${day}T08:00:00+08:00`,
      descriptionHtml: "<p>活动<strong>介绍</strong></p>",
    },
    owner,
  );
  const application = await submit(created.id, created.draftVersionId, null, 1);
  await approve(application.applicationId, created.draftVersionId, null);
  fixture.push(created);
}
const draft = await call(
  "activities",
  {
    title: tag + "-草稿",
    category: "检索验证",
    location: "公园",
    capacity: 2,
    startTime: "2031-02-01T09:00:00+08:00",
    endTime: "2031-02-01T11:00:00+08:00",
    registrationDeadline: "2031-02-01T08:00:00+08:00",
    descriptionHtml: "",
  },
  owner,
);
const get = (path, token) => call(path, undefined, token, "GET");
const search = `activities?keyword=${encodeURIComponent(tag)}&pageSize=10`;
const first = await get(search),
  second = await get(search + "&page=2");
assert.equal(first.total, 12);
assert.equal(first.items.length, 10);
assert.equal(second.items.length, 2);
assert.equal(
  new Set([...first.items, ...second.items].map((x) => x.id)).size,
  12,
);
assert.ok(!first.items.some((x) => x.id === draft.id));
const filtered = await get(
  search +
    "&category=" +
    encodeURIComponent("检索验证") +
    "&startDate=2031-01-01&endDate=2031-01-03",
);
assert.equal(filtered.total, 3);
assert.equal((await get(search + "&category=missing")).total, 0);
assert.equal((await get("activities?keyword=%25")).total, 0);
assert.equal(
  (await get("activities?pageSize=100")).items.some((x) => x.id === draft.id),
  false,
);
await call(`activities/${draft.id}`, undefined, undefined, "GET", [404]);
await call("activities?page=0", undefined, undefined, "GET", [400]);
await call(
  "activities?startDate=2031-02-01&endDate=2031-01-01",
  undefined,
  undefined,
  "GET",
  [400],
);
const chosen = fixture[0];
await call(`activities/${chosen.id}/registrations`, undefined, volunteer);
const booked = await get(`activities/${chosen.id}`, volunteer);
assert.equal(booked.myRegistrationStatus, "REGISTERED");
assert.equal(booked.remainingCapacity, 1);
const edit = await call(
  `activities/${chosen.id}/drafts`,
  {
    sourceVersionId: chosen.draftVersionId,
    baseVersionId: chosen.draftVersionId,
  },
  owner,
);
const saved = await call(
  `activities/${chosen.id}`,
  {
    versionId: edit.draftVersionId,
    baseVersionId: chosen.draftVersionId,
    draftRevision: 1,
    title: tag + "-新版",
    capacity: 1,
  },
  owner,
  "PATCH",
);
const pending = await submit(
  chosen.id,
  edit.draftVersionId,
  chosen.draftVersionId,
  saved.draftRevision,
);
assert.equal((await get(`activities/${chosen.id}`)).title, tag + "-01");
await approve(
  pending.applicationId,
  edit.draftVersionId,
  chosen.draftVersionId,
);
const updated = await get(`activities/${chosen.id}`, volunteer);
assert.equal(updated.availability, "FULL");
assert.equal(updated.myRegistrationStatus, "REGISTERED");
assert.equal(updated.remainingCapacity, 0);
assert.equal(updated.registeredCount, 1);
assert.equal(updated.title, tag + "-新版");
for (const [index, state] of ["CLOSED", "ONGOING", "ENDED"].entries()) {
  const id = fixture[index + 1].id,
    version = fixture[index + 1].draftVersionId;
  const start =
    state === "CLOSED"
      ? "NOW()+INTERVAL 1 HOUR"
      : state === "ONGOING"
        ? "NOW()-INTERVAL 1 HOUR"
        : "NOW()-INTERVAL 3 HOUR";
  const end =
    state === "ENDED" ? "NOW()-INTERVAL 1 HOUR" : "NOW()+INTERVAL 2 HOUR";
  sql(
    `SET time_zone='+08:00'; UPDATE activity_version SET registration_deadline=NOW()-INTERVAL 4 HOUR,start_time=${start},end_time=${end} WHERE id=${version};`,
  );
  assert.equal((await get(`activities/${id}`)).availability, state);
  await call(
    `activities/${id}/registrations`,
    undefined,
    volunteer,
    "POST",
    [409],
  );
}
const conflictOrders = [];
function testToken(id) {
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const data =
    encode({ alg: "HS256", typ: "JWT" }) +
    "." +
    encode({
      sub: String(id),
      tokenVersion: 0,
      exp: Math.floor(Date.now() / 1000) + 600,
    });
  return (
    data +
    "." +
    createHmac("sha256", env.JWT_SECRET).update(data).digest("base64url")
  );
}
for (const order of ["registration-first", "approval-first"]) {
  const activity = await call(
    "activities",
    {
      title: tag + "-36th-" + order,
      category: "冲突验证",
      location: "公园",
      capacity: 50,
      startTime: "2031-02-01T09:00:00+08:00",
      endTime: "2031-02-01T11:00:00+08:00",
      registrationDeadline: "2031-02-01T08:00:00+08:00",
      descriptionHtml: "",
    },
    owner,
  );
  const initial = await submit(activity.id, activity.draftVersionId, null, 1);
  await approve(initial.applicationId, activity.draftVersionId, null);
  await Promise.all(
    Array.from({ length: 35 }, (_, i) =>
      call(
        `activities/${activity.id}/registrations`,
        undefined,
        testToken(2001 + i),
      ),
    ),
  );
  const draft = await call(
    `activities/${activity.id}/drafts`,
    {
      sourceVersionId: activity.draftVersionId,
      baseVersionId: activity.draftVersionId,
    },
    owner,
  );
  const saved = await call(
    `activities/${activity.id}`,
    {
      versionId: draft.draftVersionId,
      baseVersionId: activity.draftVersionId,
      draftRevision: 1,
      capacity: 35,
    },
    owner,
    "PATCH",
  );
  const application = await submit(
    activity.id,
    draft.draftVersionId,
    activity.draftVersionId,
    saved.draftRevision,
  );
  if (order === "registration-first") {
    await call(
      `activities/${activity.id}/registrations`,
      undefined,
      testToken(2036),
    );
    await call(
      `admin/activity-review-applications/${application.applicationId}/decision`,
      {
        candidateVersionId: draft.draftVersionId,
        baseVersionId: activity.draftVersionId,
        decision: "APPROVED",
      },
      admin,
      "POST",
      [409],
    );
  } else {
    await approve(
      application.applicationId,
      draft.draftVersionId,
      activity.draftVersionId,
    );
    await call(
      `activities/${activity.id}/registrations`,
      undefined,
      testToken(2036),
      "POST",
      [409],
    );
  }
  const latest = await get(`activities/${activity.id}`);
  assert.equal(
    latest.registeredCount,
    order === "registration-first" ? 36 : 35,
  );
  assert.equal(
    latest.remainingCapacity,
    order === "registration-first" ? 14 : 0,
  );
  assert.equal(
    latest.availability,
    order === "registration-first" ? "OPEN" : "FULL",
  );
  conflictOrders.push({
    order,
    activityId: activity.id,
    registeredCount: latest.registeredCount,
    remainingCapacity: latest.remainingCapacity,
    availability: latest.availability,
  });
}
const result = {
  conflictOrders,
  result: "PASS",
  tag,
  fixtureIds: fixture.map((x) => x.id),
  hiddenDraft: draft.id,
  checks: [
    "published-only",
    "paging-without-duplicates",
    "combined-inclusive-dates",
    "literal-keyword",
    "empty-and-reset",
    "invalid-400",
    "unpublished-404",
    "registration-refresh",
    "pending-old-version",
    "approved-full-retains-registration",
    "CLOSED/ONGOING/ENDED-and-register-409",
  ],
  detailId: chosen.id,
};
writeFileSync(
  "docs/evidence/activity-browse-b.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify(result));
