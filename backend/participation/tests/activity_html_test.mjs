// Local disposable fixture only; use the private env file created by activity_runtime.mjs.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const env = JSON.parse(
  readFileSync("D:/Codex/yixing-issue18-test/env.json", "utf8"),
);
assert.equal(env.DB_NAME, "yixing_b_test");
const base = "http://127.0.0.1:23818/api/";
async function call(path, body, token, method = "POST") {
  const response = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  assert.ok(response.ok, `${path}: ${response.status} ${result.code}`);
  return result.data;
}
const login = async (username) =>
  (await call("auth/login", { username, password: env.DEMO_PASSWORD }))
    .accessToken;
const owner = await login("org_a"),
  admin = await login("admin_demo");
const dirty =
  '<p>正文<strong>加粗</strong><a href="https://example.org">外链</a><img src="x" onerror="alert(1)"></p><script>alert(1)</script>';
const clean = "<p>正文<strong>加粗</strong>外链</p>";
const created = await call(
  "activities",
  {
    title: "HTML修订验证",
    category: "环保",
    location: "公园",
    capacity: 20,
    startTime: "2030-01-10T09:00:00+08:00",
    endTime: "2030-01-10T11:00:00+08:00",
    registrationDeadline: "2030-01-09T09:00:00+08:00",
    descriptionHtml: dirty,
  },
  owner,
);
const detail = () =>
  call(`organization/activities/${created.id}`, undefined, owner, "GET");
assert.equal((await detail()).draftVersion.descriptionHtml, clean);
const saved = await call(
  `activities/${created.id}`,
  {
    versionId: created.draftVersionId,
    baseVersionId: null,
    draftRevision: 1,
    descriptionHtml: dirty,
  },
  owner,
  "PATCH",
);
assert.equal((await detail()).draftVersion.descriptionHtml, clean);
const application = await call(
  `activities/${created.id}/review-applications`,
  {
    candidateVersionId: created.draftVersionId,
    baseVersionId: null,
    draftRevision: saved.draftRevision,
  },
  owner,
);
const review = await call(
  `admin/activity-review-applications/${application.applicationId}`,
  undefined,
  admin,
  "GET",
);
assert.equal(review.candidateVersion.descriptionHtml, clean);
assert.equal(review.baseVersion, null);
await call(
  `admin/activity-review-applications/${application.applicationId}/decision`,
  {
    candidateVersionId: created.draftVersionId,
    baseVersionId: null,
    decision: "APPROVED",
  },
  admin,
);
const published = await call(
  `activities/${created.id}`,
  undefined,
  undefined,
  "GET",
);
assert.equal(published.descriptionHtml, clean);
console.log(
  JSON.stringify({
    result: "PASS",
    activityId: created.id,
    checks: ["create", "PATCH", "candidate", "approved-public"],
    html: published.descriptionHtml,
  }),
);
