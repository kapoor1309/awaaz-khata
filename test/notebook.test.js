import assert from "node:assert/strict";
import { test } from "node:test";
import { linesFrom, ordersFromLines, readDelivery } from "../site/notebook.js";

const now = new Date(2026, 11, 26, 15, 0);
const row = (more) => ({ customer: "रोहन", garment: "नीली शर्ट", work: "कॉलर बदलना", price: 200, paid: null, delivery: null, crossed_out: false, unsure: [], ...more });

test("delivery dates in a notebook become days", () => {
  const cases = { "28 ता.": "2026-12-28", "26": "2026-12-26", "5 ता.": "2027-01-05", "३० ता.": "2026-12-30", "30 Dec": "2026-12-30", "20 दिसंबर": "2026-12-20",
    "2 जनवरी": "2027-01-02", "3/1": "2027-01-03", "31": "2026-12-31", "45": "", "कल": "", "31 Feb": "" };
  for (const [written, day] of Object.entries(cases)) assert.equal(readDelivery(written, now), day, written);
  assert.equal(readDelivery("31", new Date(2027, 1, 10)), "2027-03-31");
});
test("doubtful parts of a page are pointed out, and crossed-out lines are left out", () => {
  const book = [{ customer: "रोहन", item: "नीली शर्ट", status: "stitching" }];
  const lines = linesFrom([row(), row({ customer: "राजू", crossed_out: true }), row({ customer: "सीमा", work: "कमर थोड़ी ढीली", price: null, unsure: ["garment"], delivery: "?" }),
    row({ customer: "अमित", price: 900, paid: 900, paid_in_full: true }), row({ customer: "पूजा", price: 100, paid: 500 })], book, now);
  assert.deepEqual(lines.map(({ customer }) => customer), ["रोहन", "सीमा", "अमित", "पूजा"]);
  assert.deepEqual(lines.map(({ already }) => already), [true, false, false, false]);
  assert.deepEqual(lines[0].check, []);
  assert.deepEqual(lines[1].check.sort(), ["due", "item", "price", "work"]);
  assert.deepEqual([lines[2].paid, lines[3].paid], [900, 100]);
});
test("only lines with a customer and a garment become orders", () => {
  const lines = linesFrom([row(), row({ customer: "" })], [], now);
  const orders = ordersFromLines(lines, 7, now, () => "k");
  assert.equal(orders.length, 1);
  assert.deepEqual({ ...orders[0] }, { customer: "रोहन", item: "नीली शर्ट", work: ["कॉलर बदलना"], price: 200, paid: 0, due: "", dueTime: "", place: "shop", remindAt: "",
    takenAt: "2026-12-26 15:00", heard: [], number: 7, status: "stitching", key: "k" });
});
