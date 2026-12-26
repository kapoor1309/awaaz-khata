import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { changeOrder, cleanDraft, numbersSaid, describeOrders, dueReminders, owed, readBack, readDay, sayDay, sayTime } from "../site/book.js";
import { packTag, unpackTag } from "../site/tagdata.js";
import { STORY, VOICES } from "../site/story.js";
import { SCREEN } from "../site/words.js";
import { looksWrong, numbersIn } from "../functions/api/translate.js";

const now = new Date(2026, 11, 25, 22, 0);
const neha = { number: 1, customer: "नेहा", item: "नीला सूट", work: ["आस्तीन 2 इंच छोटी करनी है"], due: "2026-12-26", place: "home", status: "stitching", price: 500, paid: 200, remindAt: "2026-12-26 15:00" };

test("days are said the way people say them", () => {
  assert.equal(sayDay("2026-12-25", now), "आज");
  assert.equal(sayDay("2026-12-26", now), "कल, 26 दिसंबर");
  assert.equal(sayDay("2027-01-02", now), "2 जनवरी");
  assert.equal(sayTime(new Date(2026, 11, 26, 15, 0)), "दोपहर 3 बजे");
});
test("impossible dates are refused", () => {
  assert.equal(readDay("2026-02-30"), null);
  assert.equal(cleanDraft({ customer: "नेहा", item: "सूट", due: "kal" }, now).due, "");
});
test("a reminder in the past is dropped", () => {
  assert.equal(cleanDraft({ remind_at: "2026-12-25 15:00" }, now).remindAt, "");
  assert.equal(cleanDraft({ remind_at: "2026-12-26 15:00" }, now).remindAt, "2026-12-26 15:00");
});
test("payments add up", () => {
  const { order, said } = changeOrder(neha, { paid_now: 300 }, now, "नेहा ने 300 रुपये दिए");
  assert.equal(owed(order), 0);
  assert.match(said[0], /कुछ बाकी नहीं/);
  assert.equal(neha.paid, 200, "the old order is untouched, so undo works");
});
test("delivering stops the reminder", () => {
  assert.equal(dueReminders([neha], new Date(2026, 11, 26, 15, 0)).length, 1);
  assert.equal(changeOrder(neha, { status: "delivered" }, now).order.remindAt, "");
});
test("changing the work asks for a new tag", () => {
  assert.equal(changeOrder(neha, { work: ["गला 1 इंच ऊपर करना है"] }, now, "गला 1 इंच ऊपर").order.tagOld, true);
});
test("the read back says what is saved", () => {
  const text = readBack(cleanDraft({ customer: "नेहा", item: "नीला सूट", due: "2026-12-26", place: "home", remind_at: "2026-12-26 15:00" }, now), now);
  assert.equal(text, "नेहा, नीला सूट। कल, 26 दिसंबर घर पहुँचाना है। कल, 26 दिसंबर दोपहर 3 बजे याद दिलाऊँगी। इसमें क्या काम करना है?");
});
test("delivered but unpaid orders stay in the book", () => {
  assert.match(describeOrders([{ ...neha, status: "delivered" }], now), /₹300/);
  assert.equal(describeOrders([{ ...neha, status: "delivered", paid: 500 }], now), "");
});
test("a tag comes back the same and carries no customer details", async () => {
  const packed = await packTag(neha);
  assert.deepEqual(await unpackTag(packed), { number: 1, item: "नीला सूट", due: "2026-12-26", work: neha.work });
  await assert.rejects(unpackTag("abcd"));
});
test("numbers are compared across scripts", () => {
  assert.equal(numbersIn("হাতা ২ ইঞ্চি"), numbersIn("आस्तीन 2 इंच"));
  assert.equal(numbersIn("௨ ౩ ೪ ૫ ୬ ੭ ८"), "2 3 4 5 6 7 8");
  assert.notEqual(numbersIn("३ इंच"), numbersIn("2 इंच"));
});
test("money that was not said is never written", () => {
  assert.match(changeOrder(neha, { paid_now: 2000 }, now, "नेहा 500 और दे गई").ask, /कितने रुपये/);
  assert.equal(owed(changeOrder(neha, { paid_now: 300 }, now, "नेहा ने पूरा हिसाब कर दिया").order), 0);
  assert.equal(cleanDraft({ price: 900 }, now, "500 रुपये").price, 0);
  assert.equal(cleanDraft({ price: 500 }, now, "गला 2 इंच", { price: 500 }).price, 500);
  assert.deepEqual(numbersSaid("₹1,20,000 और 2.25 इंच"), [120000, 2.25]);
});
test("work without a size gets a question", () => {
  assert.equal(cleanDraft({ work: ["कमर थोड़ी ढीली करनी है"] }, now).unclear, "कमर थोड़ी ढीली करनी है: कितने इंच?");
  assert.equal(cleanDraft({ work: ["कमर 1 इंच ढीली करनी है", "कॉलर बदलना है"] }, now, "कमर एक इंच ढीली, कॉलर बदलना है").unclear, "");
});
test("a reminder without a day belongs to the delivery day", () => {
  const morning = new Date(2026, 11, 25, 11, 0);
  const details = { due: "2026-12-26", remind_at: "2026-12-25 15:00" };
  assert.equal(cleanDraft(details, morning, "कल देना है, 3 बजे याद दिलाना").remindAt, "2026-12-26 15:00");
  assert.equal(cleanDraft(details, morning, "कल देना है, आज 3 बजे याद दिलाना").remindAt, "2026-12-25 15:00");
});
test("a size that was not said is never written", () => {
  const draft = cleanDraft({ work: ["कमर 1 इंच ढीली करनी है"] }, now, "पूजा की कुर्ती है, थोड़ी ढीली करनी है");
  assert.deepEqual(draft.work, ["कमर ढीली करनी है"]);
  assert.equal(draft.unclear, "कमर ढीली करनी है: कितने इंच?");
  assert.deepEqual(numbersSaid("आस्तीन डेढ़ इंच, गला दो इंच"), [1.5, 2]);
});
test("delivery is kept off the worker's tag", () => {
  assert.deepEqual(cleanDraft({ work: ["शर्ट घर पहुँचाना है", "बटन बदलना है"] }, now).work, ["बटन बदलना है"]);
});
test("a plan does not mark an order as done", () => {
  const plan = changeOrder(neha, { status: "ready", price: 500, due: "2026-12-26", remind_at: "2026-12-26 16:00" }, now, "कल नेहा के घर सूट डिलीवर करना है, 4 बजे याद दिला देना");
  assert.equal(plan.order.status, "stitching");
  assert.equal(plan.ask, undefined);
  assert.equal(plan.order.remindAt, "2026-12-26 16:00");
  assert.equal(changeOrder(neha, { status: "ready" }, now, "नेहा का सूट तैयार है").order.status, "ready");
});
test("a reminder the model forgot is still set", () => {
  const morning = new Date(2026, 11, 25, 11, 0);
  const at = (heard) => changeOrder({ ...neha, remindAt: "" }, {}, morning, heard).order.remindAt;
  assert.equal(at("कल नेहा के घर सूट देना है, मुझे 3 बजे याद दिला देना"), "2026-12-26 15:00");
  assert.equal(at("सुबह 7:30 बजे याद दिलाना"), "2026-12-26 07:30");
  assert.equal(at("आज 5 बजे याद दिलाना"), "2026-12-25 17:00");
  assert.equal(at("3 बजे आएगी"), "");
});
test("days and times can be written in English", () => {
  assert.equal(sayDay("2026-12-26", now, "en"), "Tomorrow, 26 Dec");
  assert.equal(sayTime(new Date(2026, 11, 26, 15, 5), "en"), "3:05 PM");
});
test("both screen languages have the same words", () => {
  assert.deepEqual(Object.keys(SCREEN.en).sort(), Object.keys(SCREEN.hi).sort());
});
test("invented or untranslated answers are caught", () => {
  assert.equal(looksWrong("नीली शर्ट", "Stitch the neck of the shirt with 2 stitches", "en-IN"), true);
  assert.equal(looksWrong("लाल ब्लाउज़", "लाल ब्लाउज़", "en-IN"), true);
  assert.equal(looksWrong("आस्तीन 2 इंच छोटी करनी है", "Shorten the sleeve by 2 inches", "en-IN"), false);
  assert.equal(looksWrong("आस्तीन 2 इंच छोटी करनी है", "हातोटे २ इंच लहान करा", "mr-IN"), false);
});
test("the story is complete in both languages and every voice is recorded", () => {
  assert.deepEqual(Object.keys(STORY.en).sort(), Object.keys(STORY.hi).sort());
  for (const { steps, said } of Object.values(STORY)) assert.deepEqual([steps.length, said.length], [4, 4]);
  for (const name of Object.keys(VOICES)) assert.ok(existsSync(new URL(`../site/story/${name}.m4a`, import.meta.url)), name);
});
