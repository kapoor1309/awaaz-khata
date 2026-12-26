import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { EACH_PERSON, EVERYONE, OverLimit, spend } from "../functions/limit.js";

/** Cloudflare's database is SQLite, so the real queries can run here. */
function setUp() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../setup.sql", import.meta.url), "utf8"));
  const DB = { prepare: (sql) => ({ bind: (...values) => ({ all: () => ({ results: db.prepare(sql).all(...values) }), run: async () => db.prepare(sql).run(...values) }) }),
    batch: async (statements) => statements.map((one) => one.all()) };
  return { db, env: { DB, SARVAM_API_KEY: "test" } };
}
const from = (address) => new Request("https://x.test", { headers: { "CF-Connecting-IP": address } });

test("one person is stopped, and others are not", async () => {
  const { env } = setUp();
  await spend(env, from("1.1.1.1"), EACH_PERSON);
  await assert.rejects(spend(env, from("1.1.1.1"), 1), OverLimit);
  await spend(env, from("2.2.2.2"), 1);
});
test("all visitors together are stopped", async () => {
  const { env } = setUp();
  const people = Math.floor(EVERYONE / EACH_PERSON);
  for (let i = 0; i < people; i++) await spend(env, from(`3.3.3.${i}`), EACH_PERSON);
  const rest = EVERYONE % EACH_PERSON;
  if (rest) await spend(env, from("3.3.3.99"), rest);
  await assert.rejects(spend(env, from("4.4.4.4"), 1), OverLimit);
});
test("someone over their limit does not use up everyone's budget", async () => {
  const { db, env } = setUp();
  await spend(env, from("1.1.1.1"), EACH_PERSON);
  for (let i = 0; i < 3; i++) await assert.rejects(spend(env, from("1.1.1.1"), EACH_PERSON), OverLimit);
  assert.equal(db.prepare("SELECT paise FROM usage WHERE who = 'everyone'").get().paise, EACH_PERSON);
});
test("one IPv6 home counts as one person", async () => {
  const { env } = setUp();
  await spend(env, from("2001:db8:1:2:aaaa::1"), EACH_PERSON);
  await assert.rejects(spend(env, from("2001:db8:1:2:bbbb::9"), 1), OverLimit);
});
test("addresses are never stored and old days are removed", async () => {
  const { db, env } = setUp();
  db.exec("INSERT INTO usage VALUES ('2020-01-01', 'old', 5)");
  await spend(env, from("5.5.5.5"), 3);
  const rows = db.prepare("SELECT * FROM usage").all();
  assert.equal(rows.length, 2);
  assert.ok(!JSON.stringify(rows).includes("5.5.5.5"));
});
test("without a counter nothing is spent", async () => {
  await assert.rejects(spend({}, from("1.1.1.1"), 1));
  await spend({ LOCAL: "yes" }, from("1.1.1.1"), 1);
});
