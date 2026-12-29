// Run only after activity_runtime.mjs against its disposable loopback database.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
const env = JSON.parse(
  readFileSync("D:/Codex/yixing-issue18-test/env.json", "utf8"),
);
assert.equal(env.DB_NAME, "yixing_b_test");
const results = [];
const sql = (text) =>
  execFileSync(
    "C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe",
    [
      "--no-defaults",
      "-h127.0.0.1",
      "-P23318",
      "-uroot",
      "-N",
      "yixing_b_test",
      "--default-character-set=utf8mb4",
    ],
    { input: text, encoding: "utf8" },
  );
function token(id) {
  const enc = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const h =
    enc({ alg: "HS256", typ: "JWT" }) +
    "." +
    enc({
      sub: String(id),
      exp: Math.floor(Date.now() / 1000) + 3600,
      tokenVersion: 0,
    });
  return (
    h + "." + createHmac("sha256", env.JWT_SECRET).update(h).digest("base64url")
  );
}
async function call(id, path, body, method = "POST", expected = [200, 201]) {
  const r = await fetch("http://127.0.0.1:23818/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(id ? { Authorization: "Bearer " + token(id) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json();
  assert.ok(
    expected.includes(r.status),
    `${path}: ${r.status} ${JSON.stringify(j)}`,
  );
  return { status: r.status, ...j };
}
const input = {
  title: "并发验证",
  category: "环保",
  location: "原地点",
  capacity: 50,
  descriptionHtml: "<p>虚构样本</p><script>alert(1)</script>",
  registrationDeadline: "2030-01-01T08:00:00+08:00",
  startTime: "2030-01-01T09:00:00+08:00",
  endTime: "2030-01-01T11:00:00+08:00",
};
async function create() {
  let d = (await call(21, "activities", input)).data;
  await call(null, `activities/${d.id}`, undefined, "GET", [404]);
  let a = (
    await call(21, `activities/${d.id}/review-applications`, {
      candidateVersionId: d.draftVersionId,
      baseVersionId: null,
      draftRevision: 1,
    })
  ).data;
  await call(
    1,
    `admin/activity-review-applications/${a.applicationId}/decision`,
    {
      candidateVersionId: d.draftVersionId,
      baseVersionId: null,
      decision: "APPROVED",
    },
  );
  return { id: d.id, base: d.draftVersionId };
}
async function candidate(e) {
  let d = (
    await call(21, `activities/${e.id}/drafts`, {
      sourceVersionId: e.base,
      baseVersionId: e.base,
    })
  ).data;
  let p = (
    await call(
      21,
      `activities/${e.id}`,
      {
        versionId: d.draftVersionId,
        baseVersionId: e.base,
        draftRevision: 1,
        capacity: 35,
        location: "新地点",
      },
      "PATCH",
    )
  ).data;
  let a = (
    await call(21, `activities/${e.id}/review-applications`, {
      candidateVersionId: d.draftVersionId,
      baseVersionId: e.base,
      draftRevision: p.draftRevision,
    })
  ).data;
  return { ...e, draft: d.draftVersionId, application: a.applicationId };
}
const decision = (e) => ({
  candidateVersionId: e.draft,
  baseVersionId: e.base,
  decision: "APPROVED",
});
const approve = (e) =>
  call(
    1,
    `admin/activity-review-applications/${e.application}/decision`,
    decision(e),
    "POST",
    [200, 409],
  );
const book = (e, id) =>
  call(id, `activities/${e.id}/registrations`, undefined, "POST", [201, 409]);
const log = (name, data = {}) => {
  results.push({ name, ...data });
  console.log(JSON.stringify(results.at(-1)));
};
sql(
  "SET time_zone='+08:00';" +
    Array.from(
      { length: 100 },
      (_, i) =>
        `INSERT INTO user_account(id,username,password_hash,display_name,role,verification_status) VALUES(${2001 + i},'btest${i}','!','虚构测试','VOLUNTEER','APPROVED'); INSERT INTO volunteer_profile VALUES(${2001 + i},'虚构姓名','BTEST${i}');`,
    ).join(""),
);
let e = await create();
await Promise.all(Array.from({ length: 30 }, (_, i) => book(e, 2001 + i)));
e = await candidate(e);
await call(
  22,
  `activities/${e.id}`,
  {
    versionId: e.draft,
    baseVersionId: e.base,
    draftRevision: 2,
    title: "越权",
  },
  "PATCH",
  [403],
);
let publicVersion = (await call(null, `activities/${e.id}`, undefined, "GET"))
  .data;
assert.equal(publicVersion.location, "原地点");
assert.ok(!publicVersion.descriptionHtml.includes("<script>"));
await Promise.all(Array.from({ length: 10 }, (_, i) => book(e, 2031 + i)));
let conflict = await approve(e);
assert.equal(conflict.status, 409);
assert.equal(conflict.data.registeredCount, 40);
assert.equal(conflict.data.remainingCapacity, 10);
assert.equal(
  (
    await call(
      1,
      `admin/activity-review-applications/${e.application}`,
      undefined,
      "GET",
    )
  ).data.status,
  "PENDING",
);
log("40人后降35冲突保留待审", { registered: 40, remaining: 10 });
await call(1, `admin/activity-review-applications/${e.application}/decision`, {
  ...decision(e),
  decision: "REJECTED",
  reason: "名额不足",
});
let retry = (
  await call(21, `activities/${e.id}/drafts`, {
    sourceVersionId: e.draft,
    baseVersionId: e.base,
  })
).data;
for (const field of ["startTime", "endTime"]) {
  const failure = await call(
    21,
    `activities/${e.id}`,
    {
      versionId: retry.draftVersionId,
      draftRevision: 1,
      baseVersionId: e.base,
      capacity: 50,
      [field]:
        field === "startTime"
          ? "2030-01-01T09:30:00+08:00"
          : "2030-01-01T11:30:00+08:00",
    },
    "PATCH",
    [409],
  );
  assert.equal(failure.message, "已有报名，不能修改活动开始或结束时间");
}
log("驳回复制且独立修改起止均拒绝");
for (const mode of ["先审批", "先报名", "同时竞争"]) {
  let x = await create();
  await Promise.all(Array.from({ length: 30 }, (_, i) => book(x, 2001 + i)));
  x = await candidate(x);
  let a, bookings;
  if (mode === "先审批") {
    a = await approve(x);
    bookings = await Promise.all(
      Array.from({ length: 20 }, (_, i) => book(x, 2031 + i)),
    );
  } else if (mode === "先报名") {
    bookings = await Promise.all(
      Array.from({ length: 20 }, (_, i) => book(x, 2031 + i)),
    );
    a = await approve(x);
  } else {
    [a, ...bookings] = await Promise.all([
      approve(x),
      ...Array.from({ length: 20 }, (_, i) => book(x, 2031 + i)),
    ]);
  }
  const counts = sql(
    `SELECT a.registered_count,COUNT(r.id),COUNT(DISTINCT r.volunteer_id),v.capacity FROM activity a JOIN activity_version v ON v.id=a.effective_version_id JOIN registration r ON r.activity_id=a.id WHERE a.id=${x.id} GROUP BY a.id;`,
  )
    .trim()
    .split("\t")
    .map(Number);
  assert.equal(counts[0], counts[1]);
  assert.equal(counts[0], counts[2]);
  assert.ok(counts[0] <= counts[3]);
  if (mode === "先审批") {
    assert.equal(a.status, 200);
    assert.equal(counts[0], 35);
  }
  if (mode === "先报名") {
    assert.equal(a.status, 409);
    assert.equal(counts[0], 50);
  }
  log(mode, {
    approval: a.status,
    counts,
    successfulBookings: bookings.filter((b) => b.status === 201).length,
  });
}
let x = await create();
x = await candidate(x);
sql(
  `UPDATE activity_version SET end_time='2026-01-01 11:00:00',start_time='2026-01-01 09:00:00',registration_deadline='2026-01-01 08:00:00' WHERE id=${x.draft};`,
);
assert.equal((await approve(x)).status, 409);
assert.equal(
  (
    await call(
      1,
      `admin/activity-review-applications/${x.application}`,
      undefined,
      "GET",
    )
  ).data.status,
  "EXPIRED",
);
assert.equal(
  (await call(null, `activities/${x.id}`, undefined, "GET")).data
    .effectiveVersionId,
  x.base,
);
log("候选过期失效历史保留原版");
writeFileSync(
  "D:/Codex/yixing-issue18-test/results.json",
  JSON.stringify(results, null, 2),
);
