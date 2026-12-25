// The order book itself: plain functions with no screen or network, so they are easy to test.
const DAY = 86_400_000;
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS = ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
const STATUS = ["stitching", "ready", "delivered"];

const two = (n) => String(n).padStart(2, "0");
export const dayOf = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export const stampOf = (date) => `${dayOf(date)} ${two(date.getHours())}:${two(date.getMinutes())}`;

export function readDay(value) {
  const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(value ?? "") ?? [];
  const date = y && new Date(+y, m - 1, +d);
  return date && dayOf(date) === value ? date : null;
}

export function readStamp(value) {
  const [, day, h, min] = /^(\d{4}-\d\d-\d\d)[ T](\d\d):(\d\d)/.exec(value ?? "") ?? [];
  const date = readDay(day);
  if (!date || h > 23 || min > 59) return null;
  date.setHours(+h, +min);
  return date;
}

export function sayDay(value, now, language = "hi") {
  const date = readDay(value);
  if (!date) return "";
  const away = Math.round((date - readDay(dayOf(now))) / DAY);
  if (language === "en") {
    const plain = `${date.getDate()} ${MONTHS_EN[date.getMonth()]}`;
    return { "-1": `Yesterday, ${plain}`, 0: "Today", 1: `Tomorrow, ${plain}` }[away] ?? plain;
  }
  const plain = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return { "-1": `बीते कल, ${plain}`, 0: "आज", 1: `कल, ${plain}`, 2: `परसों, ${plain}` }[away] ?? plain;
}

export function sayTime(date, language = "hi") {
  const h = date.getHours();
  if (language === "en") return `${h % 12 || 12}:${two(date.getMinutes())} ${h < 12 ? "AM" : "PM"}`;
  const part = h < 4 ? "रात" : h < 12 ? "सुबह" : h < 16 ? "दोपहर" : h < 20 ? "शाम" : "रात";
  const minutes = date.getMinutes();
  return `${part} ${h % 12 || 12}${minutes ? ` बजकर ${minutes} मिनट` : " बजे"}`;
}

export const owed = (order) => Math.max(0, (order.price ?? 0) - (order.paid ?? 0));

const money = (value) => (Number.isFinite(+value) && +value >= 0 ? +value : undefined);
const words = (value) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
// Delivering is not stitching, so it does not belong on the worker's tag.
const DELIVERY = /पहुँचा|पहुंचा|डिलीवर|डिलिवर/;
const jobs = (value) => (Array.isArray(value)
  ? value.map(words).filter((job) => job && !DELIVERY.test(job)).slice(0, 10)
  : undefined);

const SMALL = { आधा: 0.5, आधी: 0.5, एक: 1, सवा: 1.25, डेढ़: 1.5, दो: 2, ढाई: 2.5, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10 };

/** Every number the tailor said. Saaras writes "डेढ़ सौ" as 150, but may leave small ones as words. */
export function numbersSaid(said) {
  const digits = said.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? [];
  const small = said.normalize("NFC").split(/[^\p{L}\p{M}]+/u).map((word) => SPELLED.get(word)).filter(Boolean);
  return [...digits.map(Number), ...small];
}
const SPELLED = new Map(Object.entries(SMALL).map(([word, value]) => [word.normalize("NFC"), value]));

/** Takes out any size that nobody said. A made-up inch would ruin the cloth. */
function onlySaidSizes(work, known) {
  return work.map((job) => (numbersSaid(job).every((n) => known.includes(n))
    ? job
    : job.replace(/\d+(?:\.\d+)?\s*(इंच|सेंटीमीटर|सेमी)?\s*/g, "").trim()));
}

const NEEDS_SIZE = /ढील|टाइट|छोट|बड़|लंब|ऊपर|नीच|ऊँच|कम |कसन/;

/** An instruction like "थोड़ी ढीली" cannot be stitched. Ask while the customer is still in the shop. */
export function whatIsUnclear(work) {
  if (!work.length) return "इसमें क्या काम करना है?";
  const vague = work.find((job) => NEEDS_SIZE.test(`${job} `) && !/\d/.test(job));
  return vague ? `${vague}: कितने इंच?` : "";
}

/** The reminder she asked for. If the model left it out, "3 बजे याद दिला देना" is read here instead. */
function reminderFor(value, due, said, now) {
  let remind = readStamp(value);
  if (!remind && /याद/.test(said)) {
    const [, hour, minute = "0"] = /(\d{1,2})(?::(\d\d))? ?बजे/.exec(said) ?? [];
    if (hour && hour < 24 && minute < 60) {
      const evening = /शाम|रात|दोपहर/.test(said) || (hour < 8 && !/सुबह/.test(said));
      remind = new Date(now);
      remind.setHours(hour < 12 && evening ? +hour + 12 : +hour, +minute, 0, 0);
    }
  }
  // "Deliver tomorrow, remind me at 3" means 3 o'clock tomorrow, unless they say today.
  if (remind && due > remind && dayOf(remind) === dayOf(now) && !/आज|अभी|घंटे|मिनट|पहले/.test(said)) {
    remind = new Date(due.getFullYear(), due.getMonth(), due.getDate(), remind.getHours(), remind.getMinutes());
  }
  return remind && remind > now ? remind : null;
}

/**
 * Keeps only details that make sense, so a wrong guess never reaches the book.
 * said: the tailor's words. before: the draft being corrected, if there is one.
 */
export function cleanDraft(details, now, said = "", before = null) {
  const due = readDay(details.due);
  const remind = reminderFor(details.remind_at, due, said, now);
  const known = [...numbersSaid(said), before?.price ?? 0, before?.paid ?? 0];
  const rupees = (value) => (known.includes(money(value)) ? money(value) : 0);
  const work = onlySaidSizes(jobs(details.work) ?? [], [...known, ...numbersSaid((before?.work ?? []).join(" "))]);
  return {
    customer: words(details.customer) ?? "",
    item: words(details.item) ?? "",
    work,
    due: due ? details.due : "",
    place: details.place === "home" ? "home" : "shop",
    remindAt: remind ? stampOf(remind) : "",
    price: rupees(details.price),
    paid: rupees(details.paid),
    unclear: whatIsUnclear(work),
  };
}

/** Returns the changed order and what changed, in words. An amount that was not said is asked for. */
export function changeOrder(order, given, now, heard = "") {
  // The model sometimes repeats what is already written. Only real changes count.
  const details = { ...given };
  if (money(details.price) === order.price) delete details.price;
  if (details.due === order.due) delete details.due;
  if (JSON.stringify(details.work) === JSON.stringify(order.work)) delete details.work;
  // "It has to be delivered tomorrow" is a plan, so it must not mark the order as done.
  if (/(ना|नी|ने) है/.test(heard) && !/गया|गई|गए|दिया|दी है|लिया|चुक|तैयार|रेडी|बन/.test(heard)) delete details.status;

  const next = { ...order };
  const said = [];
  const numbers = numbersSaid(heard);
  const paidAll = !numbers.length && money(details.paid_now) === owed(order);
  if ((money(details.paid_now) && !paidAll && !numbers.includes(money(details.paid_now))) ||
      (money(details.price) && !numbers.includes(money(details.price)))) {
    return { order, said, ask: "कितने रुपये? फिर से बताइए।" };
  }
  if (STATUS.includes(details.status) && details.status !== order.status) {
    next.status = details.status;
    said.push({ stitching: "फिर से सिलाई में लिख दिया", ready: "तैयार लिख दिया", delivered: "दे दिया लिख दिया" }[details.status]);
    if (details.status === "delivered") next.remindAt = "";
  }
  if (money(details.price)) { next.price = money(details.price); said.push(`दाम ${next.price} रुपये लिख दिया`); }
  if (money(details.paid_now)) {
    next.paid = (order.paid ?? 0) + money(details.paid_now);
    said.push(`${money(details.paid_now)} रुपये मिले लिख दिए, अब ${owed(next) ? `${owed(next)} रुपये बाकी हैं` : "कुछ बाकी नहीं"}`);
  }
  if (readDay(details.due)) { next.due = details.due; said.push(`तारीख ${sayDay(details.due, now)} कर दी`); }
  const remind = reminderFor(details.remind_at, readDay(next.due), heard, now);
  if (remind) {
    next.remindAt = stampOf(remind);
    said.push(`${sayDay(dayOf(remind), now)} ${sayTime(remind)} याद दिला दूँगी`);
  }
  const work = onlySaidSizes(jobs(details.work) ?? [], [...numbers, ...numbersSaid(order.work.join(" "))]);
  if (work.length) { next.work = work; next.tagOld = true; said.push("काम बदल दिया, नया टैग लगाइए"); }
  return { order: next, said };
}

/** Read back from the saved details themselves, so she hears exactly what is written. */
export function readBack(draft, now) {
  const remind = readStamp(draft.remindAt);
  return [
    `${draft.customer}, ${draft.item}।`,
    draft.work.length ? `${draft.work.join(", ")}।` : "",
    draft.due ? `${sayDay(draft.due, now)} ${draft.place === "home" ? "घर पहुँचाना है" : "को देना है"}।`.replace("आज को", "आज") : "",
    draft.price ? `${draft.price} रुपये${owed(draft) !== draft.price ? `, ${owed(draft)} बाकी` : ""}।` : "",
    remind ? `${sayDay(dayOf(remind), now)} ${sayTime(remind)} याद दिलाऊँगी।` : "",
    draft.unclear || "ठीक है?",
  ].filter(Boolean).join(" ");
}

/** The book as the model reads it. Days and money are worked out here, not guessed there. */
export function describeOrders(orders, now) {
  const open = orders.filter((order) => order.status !== "delivered" || owed(order));
  const lines = open.map((order) => [
    `number ${order.number}`, order.customer, order.item, `status: ${order.status}`,
    `due: ${order.due ? `${order.due} (${sayDay(order.due, now)})` : "not said"}`,
    order.place === "home" ? "take to customer's home" : "customer collects",
    `still owed: ₹${owed(order)}`, `work: ${order.work.join("; ") || "not said"}`,
  ].join(" | "));
  if (lines.length) lines.push(`Total still owed by everyone: ₹${open.reduce((sum, order) => sum + owed(order), 0)}`);
  return lines.join("\n");
}

export function describeNow(now) {
  const day = (add) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
  const name = (date) => `${date.toLocaleDateString("en", { weekday: "long" })} ${dayOf(date)}`;
  return `${stampOf(now)}. Today (आज) ${name(day(0))}. Next days: ${[1, 2, 3, 4, 5, 6, 7].map((n) => name(day(n))).join(", ")}`;
}

export const dueReminders = (orders, now) =>
  orders.filter((order) => order.remindAt && order.status !== "delivered" && readStamp(order.remindAt) <= now);
