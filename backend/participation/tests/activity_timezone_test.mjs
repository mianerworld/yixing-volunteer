// Uses only the disposable database created by activity_runtime.mjs.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, openSync } from "node:fs";
import { spawn } from "node:child_process";
const dir = "D:/Codex/yixing-issue18-test";
const env = JSON.parse(readFileSync(dir + "/env.json", "utf8"));
assert.equal(env.DB_NAME, "yixing_b_test");
assert.equal(env.DB_PORT, "23318");
const results = [];
for (const [index, timezone] of ["UTC", "Asia/Shanghai"].entries()) {
  const port = 23819 + index;
  const process = spawn(
    "D:/IDEA/IntelliJ IDEA Community Edition 2025.2.4/jbr/bin/java.exe",
    [
      `-Duser.timezone=${timezone}`,
      "-jar",
      "backend/participation/target/participation-0.1.0.jar",
      `--server.port=${port}`,
      "--spring.profiles.active=participation-demo",
    ],
    {
      env,
      windowsHide: true,
      stdio: [
        "ignore",
        openSync(`${dir}/timezone-${index}.log`, "w"),
        "ignore",
      ],
    },
  );
  try {
    const base = `http://127.0.0.1:${port}/api/`;
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        await fetch(base + "users/me");
        ready = true;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    assert.ok(ready, "API did not start");
    async function call(
      path,
      body,
      token,
      method = "POST",
      expected = [200, 201],
    ) {
      const r = await fetch(base + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const result = await r.json();
      assert.ok(
        expected.includes(r.status),
        `${timezone} ${path} ${r.status}: ${result.message}`,
      );
      return result;
    }
    const login = async (username) =>
      (await call("auth/login", { username, password: env.DEMO_PASSWORD })).data
        .accessToken;
    const owner = await login("org_a"),
      admin = await login("admin_demo"),
      volunteer = await login("vol_a");
    const startTime = "2030-01-10T09:00:00+08:00",
      endTime = "2030-01-10T11:00:00+08:00";
    const initial = (
      await call(
        "activities",
        {
          title: "双时区回归",
          category: "环保",
          location: "公园",
          capacity: 50,
          startTime,
          endTime,
          registrationDeadline: "2030-01-09T08:00:00+08:00",
          descriptionHtml: "<p>正文</p>",
        },
        owner,
      )
    ).data;
    const application = (
      await call(
        `activities/${initial.id}/review-applications`,
        {
          candidateVersionId: initial.draftVersionId,
          baseVersionId: null,
          draftRevision: 1,
        },
        owner,
      )
    ).data;
    await call(
      `admin/activity-review-applications/${application.applicationId}/decision`,
      {
        candidateVersionId: initial.draftVersionId,
        baseVersionId: null,
        decision: "APPROVED",
      },
      admin,
    );
    const detail = (
      await call(`activities/${initial.id}`, undefined, undefined, "GET")
    ).data;
    assert.equal(detail.startTime, startTime);
    assert.equal(detail.endTime, endTime);
    await call(`activities/${initial.id}/registrations`, undefined, volunteer);
    const draft = (
      await call(
        `activities/${initial.id}/drafts`,
        {
          sourceVersionId: initial.draftVersionId,
          baseVersionId: initial.draftVersionId,
        },
        owner,
      )
    ).data;
    for (const field of ["startTime", "endTime"]) {
      const invalid = await call(
        `activities/${initial.id}`,
        {
          versionId: draft.draftVersionId,
          baseVersionId: initial.draftVersionId,
          draftRevision: 1,
          capacity: 50,
          [field]:
            field === "startTime"
              ? "2030-01-10T09:30:00+08:00"
              : "2030-01-10T11:30:00+08:00",
        },
        owner,
        "PATCH",
        [409],
      );
      assert.equal(invalid.message, "已有报名，不能修改活动开始或结束时间");
    }
    const patched = (
      await call(
        `activities/${initial.id}`,
        {
          versionId: draft.draftVersionId,
          baseVersionId: initial.draftVersionId,
          draftRevision: 1,
          location: "东门",
          capacity: 50,
        },
        owner,
        "PATCH",
      )
    ).data;
    const revised = (
      await call(
        `activities/${initial.id}/review-applications`,
        {
          candidateVersionId: draft.draftVersionId,
          baseVersionId: initial.draftVersionId,
          draftRevision: patched.draftRevision,
        },
        owner,
      )
    ).data;
    assert.equal(revised.expiresAt, endTime);
    const review = (
      await call(
        `admin/activity-review-applications/${revised.applicationId}`,
        undefined,
        admin,
        "GET",
      )
    ).data;
    assert.equal(review.candidateVersion.startTime, startTime);
    assert.equal(review.candidateVersion.endTime, endTime);
    assert.equal(review.registeredCount, 1);
    results.push({
      timezone,
      activityId: initial.id,
      startTime: detail.startTime,
      endTime: detail.endTime,
      nonTimePatchAndSubmit: "PASS",
      independentTimeChanges: "409 with booked-time message",
      registeredCount: 1,
    });
    console.log(JSON.stringify(results.at(-1)));
  } finally {
    process.kill();
  }
}
writeFileSync(
  "docs/evidence/activity-timezone-b.json",
  JSON.stringify(results, null, 2) + "\n",
);
