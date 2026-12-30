// Isolated local fixture bootstrap. Never points at a normal MySQL instance.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync, openSync } from "node:fs";
import { randomBytes } from "node:crypto";
const dir = "D:/Codex/yixing-issue18-test";
const mysql = "C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe";
const args = [
  "--no-defaults",
  "-h127.0.0.1",
  "-P23318",
  "-uroot",
  "--default-character-set=utf8mb4",
  "-N",
  "-B",
];
const sql = (text) =>
  execFileSync(mysql, args, { input: text, encoding: "utf8" });
const password = randomBytes(24).toString("hex");
const env = {
  DB_HOST: "127.0.0.1",
  DB_PORT: "23318",
  DB_NAME: "yixing_b_test",
  DB_USER: "yxb",
  DB_PASSWORD: password,
  JWT_SECRET: randomBytes(32).toString("hex"),
  DEMO_PASSWORD: randomBytes(16).toString("hex"),
};
sql(
  `CREATE DATABASE yixing_b_test; CREATE USER 'yxb'@'127.0.0.1' IDENTIFIED BY '${password}'; GRANT ALL ON yixing_b_test.* TO 'yxb'@'127.0.0.1';`,
);
for (const file of ["01_schema.sql", "02_demo.sql"])
  sql("USE yixing_b_test;\n" + readFileSync("database/" + file, "utf8"));
writeFileSync(dir + "/env.json", JSON.stringify(env));
const java = spawn(
  "D:/IDEA/IntelliJ IDEA Community Edition 2025.2.4/jbr/bin/java.exe",
  [
    "-jar",
    "backend/participation/target/participation-0.1.0.jar",
    "--server.port=23818",
    "--spring.profiles.active=participation-demo",
  ],
  {
    env: { ...process.env, ...env },
    windowsHide: true,
    detached: true,
    stdio: [
      "ignore",
      openSync(dir + "/api.log", "w"),
      openSync(dir + "/api-error.log", "w"),
    ],
  },
);
java.unref();
writeFileSync(dir + "/api.pid", String(java.pid));
console.log("Isolated schema seeded; API process started:", java.pid);
