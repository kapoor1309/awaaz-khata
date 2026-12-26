// Turns the lines read from a photo of a notebook into orders. Nothing here is saved until the tailor has checked it.
import { dayOf, isHere, stampOf, whatIsUnclear } from "./book.js";

const MONTHS = [/जन|jan/i, /फ़?र|फर|feb/i, /मार्च|mar/i, /अप्र|apr/i, /मई|may/i, /जून|jun/i, /जुल|jul/i, /अग|aug/i, /सित|sep/i, /अक्|oct/i, /नव|nov/i, /दिस|dec/i];

/** "28 ता." is the next 28th. "30 Dec" is the 30 December closest to today. */
export function readDelivery(written, now) {
  const text = String(written ?? "").replace(/[०-९]/g, (digit) => digit.charCodeAt(0) - 0x966);
  const [, first, second] = text.match(/(\d{1,2})(?:\s*[/.-]\s*(\d{1,2}))?/) ?? [];
  const day = Number(first);
  if (!day || day > 31) return "";
  const named = MONTHS.findIndex((month) => month.test(text));
  const month = named >= 0 ? named : second ? Number(second) - 1 : -1;
  const fits = (date) => date.getDate() === day;
  if (month >= 0) {
    const all = [-1, 0, 1].map((add) => new Date(now.getFullYear() + add, month, day)).filter(fits);
    return all.length ? dayOf(all.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0]) : "";
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const next = [0, 1, 2].map((add) => new Date(now.getFullYear(), now.getMonth() + add, day)).find((date) => fits(date) && date >= today);
  return next ? dayOf(next) : "";
}

const words = (value) => (typeof value === "string" ? value.trim().slice(0, 200) : "");
const money = (value) => (Number.isFinite(value) && value > 0 && value < 1_000_000 ? Math.round(value) : 0);
const same = (a, b) => a.normalize("NFC") === b.normalize("NFC");

/** The lines to show for checking. Crossed-out ones are left out, and the doubtful parts are named in `check`. */
export function linesFrom(rows, orders, now) {
  return rows.filter((row) => !row.crossed_out && (words(row.customer) || words(row.garment))).map((row) => {
    const line = {
      customer: words(row.customer), item: words(row.garment), work: words(row.work),
      price: money(row.price), due: readDelivery(row.delivery, now),
    };
    line.paid = row.paid_in_full ? line.price : Math.min(money(row.paid), line.price);
    const names = { garment: "item", delivery: "due", paid_in_full: "paid" };
    const check = new Set((row.unsure ?? []).map((name) => names[name] ?? name));
    if (!line.customer) check.add("customer");
    if (!line.item) check.add("item");
    if (!line.price) check.add("price");
    if (row.delivery && !line.due) check.add("due");
    if (line.work && whatIsUnclear({ garments: [{ item: line.item, work: [line.work], price: line.price || 1 }], total: 0 })?.what === "size") check.add("work");
    const already = orders.some((order) => isHere(order) && same(order.customer, line.customer) && same(order.item, line.item));
    return { ...line, check: [...check], already };
  });
}

/** The checked lines as orders. A line without a customer or a garment cannot be one. */
export function ordersFromLines(lines, next, now, newKey) {
  return lines.filter(({ customer, item }) => customer.trim() && item.trim()).map(({ customer, item, work, price, paid, due }, i) => ({
    customer: customer.trim(), item: item.trim(), work: work.trim() ? [work.trim()] : [], price: money(price), paid: Math.min(money(paid), money(price)),
    due, dueTime: "", place: "shop", remindAt: "", takenAt: stampOf(now), heard: [], number: next + i, status: "stitching", key: newKey(),
  }));
}
