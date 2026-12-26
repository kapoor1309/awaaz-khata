import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { changeOrder, changeOrders, cleanDraft, daySaid, numbersSaid, describeOrders, dueReminders, groupByDay, isSomeoneElse, isYes, LISTS, onlyNewGarments, ordersFrom, owed, readBack, readDay, sayDay, sayDue, sayReminder, sayTime, timesSaid, workerSaid } from "../site/book.js";
import { newKey, packTag, unpackTag } from "../site/tagdata.js";
import { STORY, VOICES } from "../site/story.js";
import { SCREEN } from "../site/words.js";
import { plainWords } from "../functions/tailorwords.js";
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
  assert.equal(cleanDraft({ customer: "नेहा", garments: [{ item: "सूट" }], due: "kal" }, now).due, "");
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
  const text = readBack(cleanDraft({ customer: "नेहा", garments: [{ item: "नीला सूट" }], due: "2026-12-26", place: "home", remind_at: "2026-12-26 15:00" }, now), now);
  assert.equal(text, "नेहा, नीला सूट। कल, 26 दिसंबर घर पहुँचाना है। कल, 26 दिसंबर दोपहर 3 बजे याद दिलाऊँगी। इसमें क्या काम करना है?");
});
test("delivered but unpaid orders stay in the book", () => {
  assert.match(describeOrders([{ ...neha, status: "delivered" }], now), /₹300/);
  assert.equal(describeOrders([{ ...neha, status: "delivered", paid: 500 }], now), "");
});
test("a tag comes back the same and carries no customer details", async () => {
  const packed = await packTag(neha);
  assert.deepEqual(await unpackTag(packed), { number: 1, item: "नीला सूट", due: "2026-12-26", work: neha.work, key: undefined });
  const key = newKey();
  assert.match(key, /^[\w-]{16}$/);
  assert.equal((await unpackTag(await packTag({ ...neha, key }))).key, key);
  await assert.rejects(unpackTag("abcd"));
});
test("a worker's word reaches the right order", () => {
  const orders = [{ ...neha, key: "a", status: "stitching" }, { ...neha, number: 2, item: "काली पैंट", key: "b", status: "stitching" }];
  const done = workerSaid(orders, { key: "b", kind: "done", words: "হয়ে গেছে", hindi: "हो गया", at: 0 }, now);
  assert.deepEqual(done.orders.map(({ status }) => status), ["stitching", "ready"]);
  assert.match(done.said, /काली पैंट: तैयार है।$/);
  assert.equal(workerSaid(done.orders, { key: "b", kind: "done" }, now).said, undefined);
  assert.equal(workerSaid(done.orders, { key: "b", kind: "undone" }, now).orders[1].status, "stitching");
  const note = workerSaid(orders, { key: "a", kind: "message", words: "নীল সুতো নেই", hindi: "नीला धागा नहीं है।", at: 0 }, now);
  assert.equal(note.orders[0].status, "stitching");
  assert.equal(note.orders[0].notes[0].hindi, "नीला धागा नहीं है।");
  assert.match(note.said, /नीला धागा नहीं है।$/);
  assert.deepEqual(workerSaid(note.orders, { key: "a", kind: "done" }, now).orders[0].notes, []);
  assert.equal(workerSaid(orders, { key: "z", kind: "done" }, now).said, undefined);
  assert.equal(workerSaid([{ ...orders[0], status: "delivered" }], { key: "a", kind: "undone" }, now).said, undefined);
});
test("numbers are compared across scripts", () => {
  assert.equal(numbersIn("হাতা ২ ইঞ্চি"), numbersIn("आस्तीन 2 इंच"));
  assert.equal(numbersIn("௨ ౩ ೪ ૫ ୬ ੭ ८"), "2 3 4 5 6 7 8");
  assert.notEqual(numbersIn("३ इंच"), numbersIn("2 इंच"));
});
test("money that was not said is never written", () => {
  assert.match(changeOrder(neha, { paid_now: 2000 }, now, "नेहा 500 और दे गई").ask, /कितने रुपये/);
  assert.equal(owed(changeOrder(neha, { paid_now: 300 }, now, "नेहा ने पूरा हिसाब कर दिया").order), 0);
  assert.equal(cleanDraft({ garments: [{ item: "सूट", price: 900 }] }, now, "500 रुपये").garments[0].price, 0);
  assert.equal(cleanDraft({ garments: [{ item: "सूट", price: 500 }] }, now, "गला 2 इंच", { garments: [{ item: "सूट", work: [], price: 500 }] }).garments[0].price, 500);
  assert.deepEqual(numbersSaid("₹1,20,000 और 2.25 इंच"), [120000, 2.25]);
});
test("work without a size gets a question", () => {
  assert.equal(cleanDraft({ garments: [{ item: "पैंट", work: ["कमर थोड़ी ढीली करनी है"] }] }, now).unclear.what, "size");
  assert.equal(cleanDraft({ garments: [{ item: "पैंट", work: ["कमर 1 इंच ढीली करनी है", "कॉलर बदलना है"] }] }, now, "कमर एक इंच ढीली, कॉलर बदलना है").unclear, null);
});
test("a reminder without a day belongs to the delivery day", () => {
  const morning = new Date(2026, 11, 25, 11, 0);
  const details = { due: "2026-12-26", remind_at: "2026-12-25 15:00" };
  assert.equal(cleanDraft(details, morning, "कल देना है, 3 बजे याद दिलाना").remindAt, "2026-12-26 15:00");
  assert.equal(cleanDraft(details, morning, "कल देना है, आज 3 बजे याद दिलाना").remindAt, "2026-12-25 15:00");
});
test("a size that was not said is never written", () => {
  const draft = cleanDraft({ garments: [{ item: "कुर्ती", work: ["कमर 1 इंच ढीली करनी है"] }] }, now, "पूजा की कुर्ती है, थोड़ी ढीली करनी है");
  assert.deepEqual(draft.garments[0].work, ["कमर ढीली करनी है"]);
  assert.equal(draft.unclear.job, "कमर ढीली करनी है");
  assert.deepEqual(numbersSaid("आस्तीन डेढ़ इंच, गला दो इंच"), [1.5, 2]);
});
test("delivery is kept off the worker's tag", () => {
  assert.deepEqual(cleanDraft({ garments: [{ item: "शर्ट", work: ["शर्ट घर पहुँचाना है", "बटन बदलना है"] }] }, now).garments[0].work, ["बटन बदलना है"]);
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
test("an order remembers when and how it was said, also after a correction", () => {
  const first = cleanDraft({ customer: "नेहा", garments: [{ item: "नीला सूट" }] }, now, "नेहा का नीला सूट");
  const later = new Date(2026, 11, 25, 22, 3);
  const fixed = cleanDraft({ customer: "नेहा", garments: [{ item: "लाल सूट" }] }, later, "नहीं, लाल सूट", first);
  assert.equal(fixed.takenAt, "2026-12-25 22:00");
  assert.deepEqual(fixed.heard, ["नेहा का नीला सूट", "नहीं, लाल सूट"]);
});
test("every change is kept with its time", () => {
  const paid = changeOrder(neha, { paid_now: 100 }, now, "नेहा ने 100 रुपये दिए").order;
  const ready = changeOrder(paid, { status: "ready" }, now, "नेहा का सूट तैयार है").order;
  assert.deepEqual(ready.log, [
    { at: "2026-12-25 22:00", what: "paid", value: 100 }, { at: "2026-12-25 22:00", what: "status", value: "ready" },
  ]);
  assert.equal(changeOrder(neha, {}, now).order.log, undefined);
});
test("orders are put under the right day", () => {
  const book = [
    { ...neha, number: 1, due: "2026-12-24" }, // From before times were saved.
    { ...neha, number: 2, due: "2026-12-27", takenAt: "2026-12-24 10:00" },
    { ...neha, number: 3, due: "", takenAt: "2026-12-25 09:00" },
    { ...neha, number: 4, due: "2026-12-26", takenAt: "2026-12-25 11:30" },
  ];
  const view = (by) => groupByDay(book, by, now).map(({ day, orders }) => [day, orders.map(({ number }) => number)]);
  assert.deepEqual(view("taken"), [["2026-12-25", [4, 3]], ["2026-12-24", [2]], ["", [1]]]);
  assert.deepEqual(view("due"), [["late", [1]], ["2026-12-26", [4]], ["2026-12-27", [2]], ["", [3]]]);
});
test("a handed over order stays open until it is paid, and finished orders are not lost", () => {
  const given = { ...neha, status: "delivered" };
  assert.deepEqual([LISTS.open(given), LISTS.money(given), LISTS.finished(given)], [true, true, false]);
  assert.deepEqual([LISTS.open({ ...given, paid: 500 }), LISTS.finished({ ...given, paid: 500 })], [false, true]);
  assert.match(describeOrders([{ ...given, paid: 500, takenAt: "2026-12-25 09:00" }], now), /taken today.*: 1/);
});
test("work becomes a clear instruction with words translators know", () => {
  assert.equal(plainWords("मोहरी 1 इंच कम करनी है"), "बॉटम 1 इंच कम करें");
  assert.equal(plainWords("बाज़ू छोटी करनी है"), "स्लीव छोटी करें");
  assert.equal(plainWords("अस्तर लगाना है"), "लाइनिंग लगाएँ");
  assert.equal(plainWords("गलत सिलाई, कपड़ा पुराना है"), "गलत सिलाई, कपड़ा पुराना है");
});

const shirt = { item: "नीली शर्ट", work: ["कॉलर बदलना है"] };
const trousers = { item: "नीली पैंट", work: ["लंबाई 1 इंच कम करनी है"] };
const rohan = (prices, more, said) => cleanDraft({ customer: "रोहन", garments: [{ ...shirt, price: prices[0] }, { ...trousers, price: prices[1] }], ...more }, now, said);

test("two garments for one customer become two orders with their own prices", () => {
  const draft = rohan([700, 800], { paid: 1000 }, "शर्ट 700, पैंट 1 इंच कम 800, 1000 एडवांस");
  assert.equal(draft.unclear, null);
  assert.match(readBack(draft, now), /रोहन के 2 कपड़े.*700 रुपये.*800 रुपये.*कुल 1500 रुपये, 500 बाकी/);
  const saved = ordersFrom(draft, 5);
  assert.deepEqual(saved.map(({ number, item, price, paid, status }) => [number, item, price, paid, status]),
    [[5, "नीली शर्ट", 700, 700, "stitching"], [6, "नीली पैंट", 800, 300, "stitching"]]);
  assert.ok(!("garments" in saved[0]) && !("unclear" in saved[0]));
});
test("one price for everything is not enough", () => {
  assert.deepEqual(rohan([], { total_price: 1500 }, "1 इंच, दोनों के 1500").unclear, { what: "split", total: 1500 });
  assert.equal(rohan([700], { total_price: 1500 }, "1 इंच, कुल 1500, शर्ट के 700").garments[1].price, 800);
  assert.deepEqual(rohan([700], {}, "1 इंच, शर्ट के 700").unclear, { what: "price", item: "नीली पैंट" });
});
test("a garment is never written as work", () => {
  const draft = cleanDraft({ customer: "रोहन", garments: [{ item: "नीली शर्ट", work: ["नीली शर्ट", "नीली पैंट"] }, { item: "नीली पैंट" }] }, now);
  assert.deepEqual(draft.garments[0].work, []);
});
test("news about both garments changes both, and money is shared", () => {
  const book = ordersFrom(rohan([700, 800], {}, "700 800 1 इंच"), 1);
  const paid = changeOrders(book, { numbers: [1, 2], paid_now: 1000 }, now, "रोहन ने 1000 रुपये दिए");
  assert.deepEqual(paid.orders.map((order) => order.paid), [700, 300]);
  assert.match(paid.said, /1000 रुपये मिले.*कुल 500 रुपये बाकी/);
  const taken = changeOrders(paid.orders, { numbers: [1, 2], status: "delivered" }, now, "रोहन दोनों ले गया");
  assert.deepEqual(taken.orders.map((order) => order.status), ["delivered", "delivered"]);
  assert.match(changeOrders(book, { numbers: [1, 2], paid_now: 900 }, now, "रोहन ने 500 दिए").ask, /कितने रुपये/);
  assert.match(changeOrders(book, { numbers: [1, 2], price: 900 }, now, "900 कर दो").ask, /किस कपड़े/);
  assert.match(describeOrders(book, now), /रोहन has 2 orders: 1 \(नीली शर्ट\), 2 \(नीली पैंट\)\. Owed for all of them: ₹1500/);
});
test("adding a garment keeps the one before it, and correcting replaces it", () => {
  const before = cleanDraft({ customer: "रोहन", garments: [{ ...shirt, price: 700 }] }, now, "शर्ट 700");
  const only = { customer: "रोहन", garments: [{ item: "नीली पैंट", price: 800 }] };
  const items = (said) => cleanDraft(only, now, said, before).garments.map(({ item, price }) => [item, price]);
  assert.deepEqual(items("एक नीली पैंट भी है, 800 रुपये"), [["नीली शर्ट", 700], ["नीली पैंट", 800]]);
  assert.deepEqual(items("शर्ट नहीं, नीली पैंट है, 800 रुपये"), [["नीली पैंट", 800]]);
});
test("another customer does not wipe an unsaved order", () => {
  const before = cleanDraft({ customer: "रोहन", garments: [shirt] }, now);
  const seema = { customer: "सीमा", garments: [{ item: "हरा लहंगा" }] };
  assert.equal(isSomeoneElse(seema, before, "सीमा का हरा लहंगा है"), true);
  assert.equal(isSomeoneElse({ customer: "रोशन", garments: [shirt] }, before, "रोहन नहीं, रोशन"), false);
  // The model kept the old name, but the words say it is hers.
  const mixed = { customer: "रोहन", garments: [shirt, { item: "हरा लहंगा" }] };
  assert.equal(isSomeoneElse(mixed, before, "सीमा का हरा लहंगा है"), true);
  assert.equal(isSomeoneElse(mixed, before, "सीमा जी का एक हरा लहंगा भी है"), true);
  for (const said of ["रोहन का हरा लहंगा भी है", "एक हरा लहंगा भी है", "उसका एक हरा लहंगा भी है", "कॉटन का हरा लहंगा भी है"]) {
    assert.equal(isSomeoneElse(mixed, before, said), false, said);
  }
  assert.equal(isSomeoneElse(seema, null, "सीमा का हरा लहंगा है"), false);
});
test("only a plain yes counts as yes", () => {
  for (const said of ["हाँ, ठीक है", "ठीक है।", "जी हाँ", "हाँ लिख लो", "ओके सेव कर दो"]) assert.equal(isYes(said), true, said);
  for (const said of ["ठीक है, पर 600 रुपये", "नहीं", "हाँ, और एक पैंट भी", "है", "रोहन का ठीक कर दो"]) assert.equal(isYes(said), false, said);
});
test("saved garments are not copied into a new order", () => {
  const saved = [{ ...neha, customer: "रोहन", item: "नीली पैंट" }];
  const items = (list, said) => onlyNewGarments({ customer: "रोहन", garments: list.map((item) => ({ item })) }, saved, null, said).garments.map(({ item }) => item);
  assert.deepEqual(items(["नीली पैंट", "काली पैंट"], "रोहन की एक काली पैंट भी है"), ["काली पैंट"]);
  assert.deepEqual(items(["नीली पैंट", "काली पैंट"], "रोहन की नीली पैंट और काली पैंट है"), ["नीली पैंट", "काली पैंट"]);
  assert.deepEqual(items(["नीली पैंट"], "रोहन की ब्लू पैंट है"), ["नीली पैंट"]);
});

const book = () => [
  { ...neha, number: 1, customer: "रोहन", item: "नीली शर्ट", price: 700, paid: 0, status: "stitching" },
  { ...neha, number: 2, customer: "रोहन", item: "नीली पैंट", price: 1000, paid: 200, status: "stitching", remindAt: "2026-12-25 09:00" },
];
test("a saved order can be removed and brought back", () => {
  // Word for word from testing. The model chose the order but left the status out.
  const { orders, said } = changeOrders(book(), { numbers: [2] }, now, "हाँ, रोहन का नीली पैंट वाला ऑर्डर हटा दो।");
  assert.equal(orders[1].status, "cancelled");
  assert.equal(orders[0].status, "stitching");
  assert.match(said, /हटा दिया.*200 रुपये पहले मिल चुके/);
  assert.equal(owed(orders[1]), 0);
  assert.deepEqual([LISTS.open, LISTS.money, LISTS.finished, LISTS.removed].map((fits) => fits(orders[1])), [false, false, false, true]);
  assert.deepEqual(dueReminders(orders, now), []);
  assert.match(describeOrders(orders, now), /nothing is owed for them: number 2 रोहन नीली पैंट/);
  const back = changeOrders(orders, { numbers: [2], status: "stitching" }, now, "नीली पैंट वापस ले आओ");
  assert.equal(owed(back.orders[1]), 800);
});
test("removing asks when two orders fit, and cancelling a reminder removes nothing", () => {
  const shirts = [...book(), { ...book()[0], number: 3, item: "सफ़ेद शर्ट" }, { ...book()[1], number: 4 }];
  assert.match(changeOrders(shirts, { numbers: [1], status: "cancelled" }, now, "रोहन की शर्ट हटा दो").ask, /नीली शर्ट या सफ़ेद शर्ट/);
  assert.equal(changeOrders(shirts, { numbers: [3], status: "cancelled" }, now, "रोहन की सफेद शर्ट हटा दो").orders[2].status, "cancelled");
  assert.match(changeOrders(shirts, { numbers: [2], status: "cancelled" }, now, "रोहन की नीली पैंट हटा दो").ask, /बटन दबाइए/);
  assert.equal(changeOrders(shirts, { numbers: [2], status: "cancelled" }, now).orders[1].status, "cancelled");
  assert.ok(changeOrders(book(), { numbers: [2] }, now, "पैंट का रिमाइंडर हटा दो").ask);
});
test("no work needed is an answer", () => {
  const before = cleanDraft({ customer: "रोहन", garments: [{ item: "नीली पैंट" }] }, now, "रोहन की नीली पैंट है");
  assert.equal(before.unclear.what, "work");
  assert.equal(cleanDraft(before, now, "नीली पैंट में कुछ काम नहीं करना है, सब काम हो रखा है", before).unclear, null);
});
test("naming a saved order to say where a new garment goes does not copy it", () => {
  const saved = [{ ...neha, customer: "रोहन", item: "शर्ट", work: ["फुल स्लीव्स में करनी है"] }];
  const before = cleanDraft({ customer: "रोहन", garments: [{ item: "नीली पैंट" }] }, now);
  const details = { customer: "रोहन", garments: [{ item: "शर्ट", work: ["फुल स्लीव्स में करनी है"] }, { item: "नीली पैंट", work: [] }] };
  const items = (said) => onlyNewGarments(details, saved, before, said).garments.map(({ item }) => item);
  assert.deepEqual(items("जो रोहन का शर्ट वाला ऑर्डर था, उसी में ये वाला ऑर्डर डाल दो।"), ["नीली पैंट"]);
});
test("blue pant and neeli pant are one garment", () => {
  const before = cleanDraft({ customer: "रोहन", garments: [{ item: "नीली पैंट", price: 1000 }] }, now, "नीली पैंट 1000");
  const both = cleanDraft({ customer: "रोहन", garments: [{ item: "नीली पैंट", price: 1000 }, { item: "ब्लू पैंट", price: 1000 }] }, now, "ब्लू पैंट भी, 1000", before);
  assert.deepEqual(both.garments.map(({ item }) => item), ["नीली पैंट"]);
  assert.equal(cleanDraft({ customer: "रोहन", garments: [{ item: "ब्लू पैंट" }] }, now, "ब्लू पैंट भी है", before).garments.length, 1);
  assert.equal(cleanDraft({ customer: "रोहन", garments: [{ item: "शर्ट" }, { item: "शर्ट" }] }, now, "दो शर्ट").garments.length, 2);
});
test("one order is said, so two are not removed", () => {
  const two = [...book(), { ...book()[1], number: 3, item: "काली पैंट" }];
  assert.match(changeOrders(two, { numbers: [2, 3], status: "cancelled" }, now, "रोहन का पैंट वाला ऑर्डर हटा दो").ask, /नीली पैंट या काली पैंट/);
  assert.equal(changeOrders(two, { numbers: [2, 3], status: "cancelled" }, now, "रोहन की दोनों पैंट हटा दो").orders.filter(LISTS.removed).length, 2);
  assert.equal(changeOrders(two, { numbers: [2], status: "cancelled" }, now, "रोहन की ब्लू पैंट हटा दो").orders[1].status, "cancelled");
});
test("the model is told about reminders, and repeating one changes nothing", () => {
  const order = { ...neha, number: 1, status: "stitching", remindAt: "2026-12-26 17:00" };
  assert.match(describeOrders([order, { ...order, number: 2, remindAt: "" }], now), /reminder: 2026-12-26 17:00 \(कल, 26 दिसंबर शाम 5 बजे\)[^]*reminder: none/);
  const { said } = changeOrder(order, { status: "ready", remind_at: "2026-12-26 17:00" }, now, "नेहा का सूट तैयार है");
  assert.equal(said.length, 1);
});
test("details the model did not repeat stay in the unsaved order", () => {
  const before = cleanDraft({ customer: "रोहन", garments: [{ ...shirt, price: 700 }], due: "2026-12-27", place: "home", paid: 100, remind_at: "2026-12-27 17:00" }, now, "700, 100 एडवांस, 5 बजे याद दिलाना");
  const after = cleanDraft({ customer: "रोहन", garments: [{ item: "काली पैंट" }, { item: "नीली शर्ट" }] }, now, "और उसकी एक काली पैंट भी लिख लो", before);
  assert.deepEqual(after.garments.map(({ item, work, price }) => [item, work, price]), [["काली पैंट", [], 0], ["नीली शर्ट", ["कॉलर बदलना है"], 700]]);
  assert.deepEqual([after.due, after.place, after.paid, after.remindAt], ["2026-12-27", "home", 100, "2026-12-27 17:00"]);
});
test("each time goes to the delivery or to the reminder", () => {
  const kinds = (said) => timesSaid(said).map(({ time, kind }) => `${kind} ${time}`);
  assert.deepEqual(kinds("कल 5 बजे वो डिलीवर करना है"), ["give 17:00"]);
  assert.deepEqual(kinds("कल 5 बजे डिलीवर करना है, 3 बजे याद दिला देना"), ["give 17:00", "remind 15:00"]);
  assert.deepEqual(kinds("मुझे 3 बजे याद दिला देना, 5 बजे देना है"), ["remind 15:00", "give 17:00"]);
  assert.deepEqual(kinds("डिलीवरी शाम 6 बजे और रिमाइंडर सुबह 11 बजे"), ["give 18:00", "remind 11:00"]);
  assert.deepEqual(kinds("रिमाइंडर 4 बजे का लगा दो, डिलीवरी 6 बजे है"), ["remind 16:00", "give 18:00"]);
  assert.deepEqual(kinds("याद दिला देना 3 बजे"), ["remind 15:00"]);
  assert.deepEqual(kinds("साढ़े पाँच बजे तक चाहिए, सुबह 10:30 बजे याद दिलाना"), ["give 17:30", "remind 10:30"]);
});
const eleven = new Date(2026, 11, 25, 11, 0);
const wants = (said, extra = {}, before = null) => {
  const { dueTime, remindAt } = cleanDraft({ customer: "रोहन", garments: [{ item: "शर्ट" }], due: "2026-12-26", ...extra }, eleven, said, before);
  return [dueTime, remindAt];
};
test("delivery time and reminder are kept apart", () => {
  // Word for word from testing: the model called the delivery time a reminder.
  assert.deepEqual(wants("कल 5 बजे वो डिलीवर करना है।", { remind_at: "2026-12-26 17:00" }), ["17:00", ""]);
  assert.deepEqual(wants("कल 5 बजे डिलीवर करना है, 3 बजे याद दिला देना", { due_time: "15:00", remind_at: "2026-12-26 17:00" }), ["17:00", "2026-12-26 15:00"]);
  assert.deepEqual(wants("कल देना है, 3 बजे याद दिलाना", { due_time: "15:00" }), ["", "2026-12-26 15:00"]);
  assert.deepEqual(wants("कल 5 बजे देना है, 1 घंटे पहले याद दिलाना"), ["17:00", "2026-12-26 16:00"]);
  assert.deepEqual(wants("कल देना है", { due_time: "18:00" }), ["", ""]);
  const before = cleanDraft({ customer: "रोहन", garments: [{ item: "शर्ट" }], due: "2026-12-26" }, eleven, "कल 5 बजे डिलीवर करना है");
  assert.deepEqual(wants("और 3 बजे याद दिला देना", {}, before), ["17:00", "2026-12-26 15:00"]);
});
test("the delivery time is read back, listed, changed and counts as late", () => {
  const draft = cleanDraft({ customer: "रोहन", garments: [{ item: "शर्ट", work: ["बटन लगाने हैं"] }], due: "2026-12-26" }, eleven, "बटन लगाने हैं, कल 5 बजे देना है, 3 बजे याद दिलाना");
  assert.match(readBack(draft, eleven), /कल, 26 दिसंबर शाम 5 बजे देना है।.*दोपहर 3 बजे याद दिलाऊँगी/);
  const [order] = ordersFrom(draft, 1);
  assert.match(describeOrders([order], eleven), /delivery time: 17:00 \(शाम 5 बजे\).*reminder: 2026-12-26 15:00/);
  const changed = changeOrder(order, { due_time: "18:00" }, eleven, "रोहन की डिलीवरी 6 बजे कर दो");
  assert.deepEqual([changed.order.dueTime, changed.order.remindAt], ["18:00", "2026-12-26 15:00"]);
  assert.equal(sayDue(order, eleven, "en"), "Tomorrow, 26 Dec, 5:00 PM");
  const at = (hour) => groupByDay([order], "due", new Date(2026, 11, 26, hour))[0].day;
  assert.deepEqual([at(16), at(18)], ["2026-12-26", "late"]);
});
test("a reminder says by when", () => {
  assert.equal(sayReminder({ ...neha, dueTime: "17:00" }, now), "याद दिला रही हूँ: नेहा, नीला सूट, कल, 26 दिसंबर शाम 5 बजे घर पहुँचाना है।");
  assert.equal(sayReminder({ ...neha, due: "", place: "shop" }, now), "याद दिला रही हूँ: नेहा, नीला सूट।");
});
test("kal is always tomorrow for a delivery", () => {
  const said = "कल नेहा के घर नीला सूट पहुँचाना है। आस्तीन 2 इंच छोटी करनी है। 500 रुपये, मुझे 3 बजे याद दिला देना।";
  const draft = cleanDraft({ customer: "नेहा", garments: [{ item: "नीला सूट" }], due: "2026-12-27", remind_at: "2026-12-26 15:00" }, eleven, said);
  assert.deepEqual([draft.due, draft.remindAt], ["2026-12-26", "2026-12-26 15:00"]);
  const day = (words) => daySaid(words, eleven);
  assert.equal(day("परसों देना है, कल याद दिलाना"), "2026-12-27");
  assert.equal(day("आज शाम 5 बजे तक चाहिए"), "2026-12-25");
  for (const words of ["सोमवार को देना है", "कल की जगह परसों देना है", "कल देना था", "कल याद दिला देना", "300 रुपये"]) assert.equal(day(words), "", words);
  assert.equal(changeOrder({ ...neha, due: "2026-12-30" }, { due: "2026-12-27" }, eleven, "नेहा का सूट कल देना है").order.due, "2026-12-26");
});
test("a garment that is already finished starts as ready", () => {
  const pranshu = "एक ऑर्डर लिखो, कल प्रांशु को मुझे एक शर्ट देनी है जिसकी प्राइस ₹1000 है जो कि स्टिच करनी है। एक मुझे प्रांशु को शॉर्ट्स देनी है जो कि रेडी है जिसकी प्राइस ₹500 है और मुझे कल 1 बजे रिमाइंड करा देना।";
  const two = { customer: "प्रांशु", garments: [{ item: "शर्ट", work: ["स्टिच करनी है"], price: 1000 }, { item: "शॉर्ट्स", work: [], price: 500 }] };
  const draft = cleanDraft(two, eleven, pranshu);
  assert.deepEqual(draft.garments.map(({ ready }) => ready), [false, true]);
  assert.equal(draft.unclear, null);
  assert.match(readBack(draft, eleven), /शॉर्ट्स, तैयार है, 500 रुपये/);
  assert.deepEqual(ordersFrom(draft, 1).map(({ status }) => status), ["stitching", "ready"]);
  assert.ok(!("ready" in ordersFrom(draft, 1)[0]));
  // It stays ready in the next turn, and can be taken back.
  assert.deepEqual(cleanDraft(two, eleven, "5 बजे देना है", draft).garments.map(({ ready }) => ready), [false, true]);
  assert.deepEqual(cleanDraft(two, eleven, "शॉर्ट्स रेडी नहीं है", draft).garments.map(({ ready }) => ready), [false, false]);
});
test("wanting it ready is not being ready", () => {
  const ready = (said) => cleanDraft({ customer: "नेहा", garments: [{ item: "सूट", ready: true }] }, eleven, said).garments[0].ready;
  for (const said of ["सूट कल तक रेडी चाहिए", "सूट कल तक तैयार करना है", "नेहा का सूट है"]) assert.equal(ready(said), false, said);
  for (const said of ["नेहा का सूट रेडी है", "सूट तैयार हो गया है, बस देना है"]) assert.equal(ready(said), true, said);
});
test("work is never copied from the customer's other garment", () => {
  const job = "लंबाई 1 इंच कम करनी है";
  const saved = [{ ...neha, customer: "रोहन", item: "नीली पैंट", work: [job] }];
  const details = { customer: "रोहन", garments: [{ item: "काली पैंट", work: [job] }] };
  const work = (said) => cleanDraft(onlyNewGarments(details, saved, null, said), now, said).garments[0].work;
  assert.deepEqual(work("रोहन की एक काली पैंट भी लिख लो"), []);
  assert.deepEqual(work("रोहन की काली पैंट है, लंबाई एक इंच कम करनी है"), [job]);
});
test("the एक in 'एक पैंट' is not a size", () => {
  const work = (said) => cleanDraft({ customer: "रोहन", garments: [{ item: "पैंट", work: ["कमर 1 इंच ढीली करनी है"] }] }, now, said).garments[0].work;
  assert.deepEqual(work("एक पैंट है, कमर ढीली करनी है"), ["कमर ढीली करनी है"]);
  assert.deepEqual(work("पैंट की कमर एक इंच ढीली करनी है"), ["कमर 1 इंच ढीली करनी है"]);
});
