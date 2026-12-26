// The order book itself: plain functions with no screen or network, so they are easy to test.
const DAY = 86_400_000;
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS = ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
const STATUS = ["stitching", "ready", "delivered", "cancelled"];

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

export const owed = (order) => (order.status === "cancelled" ? 0 : Math.max(0, (order.price ?? 0) - (order.paid ?? 0)));
/** Still in the shop: not handed over and not removed. */
export const isHere = (order) => order.status !== "delivered" && order.status !== "cancelled";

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

const bare = (said) => String(said ?? "").normalize("NFD").replace(/\u093c/g, "").split(/[^\p{L}\p{M}]+/u).filter(Boolean);
const COLOURS = [["नीला", "नीली", "नीले", "ब्लू"], ["काला", "काली", "काले", "ब्लैक"], ["लाल", "रेड"], ["सफेद", "वाइट", "व्हाइट"], ["हरा", "हरी", "हरे", "ग्रीन"],
  ["पीला", "पीली", "पीले", "येलो"], ["गुलाबी", "पिंक"], ["भूरा", "भूरी", "भूरे", "ब्राउन"]].map((names) => names.map((name) => bare(name)[0]));
/** "ब्लू पैंट" and "नीली पैंट" are one garment. */
const garmentKey = (item) => bare(item).map((word) => COLOURS.find((names) => names.includes(word))?.[0] ?? word).join(" ");

/** Numbers that can be a size. In "एक काली पैंट" the एक only means "a". */
const sizesSaid = (said) => numbersSaid(said.normalize("NFC").replace(/(?<!\p{L})एक(?=\s+(?!इंच|सें|सेमी|कर|ही|और)\p{L})/gu, ""));

/** Takes out any size that nobody said. A made-up inch would ruin the cloth. */
function onlySaidSizes(work, known) {
  return work.map((job) => (numbersSaid(job).every((n) => known.includes(n))
    ? job
    : job.replace(/\d+(?:\.\d+)?\s*(इंच|सेंटीमीटर|सेमी)?\s*/g, "").trim()));
}

// "इसमें कुछ काम नहीं करना है, सब काम हो रखा है". Then asking for the work again would only annoy.
const NO_WORK = /काम\s+(?:\S+\s+)?नहीं|कुछ\s+(?:\S+\s+)?नहीं करना|(?:सब|सारा|पूरा) काम हो/;
// "रेडी है" is finished. "कल तक रेडी चाहिए" and "रेडी करनी है" are not.
const READY = /(?:रेडी|तैयार)\s+(?:है|हैं|हो\s+(?:गई|गया|गए|चुक|रख))(?!\s+नहीं)|(?:सब|सारा|पूरा) काम हो (?:गया|चुक|रख)/;
const NOT_READY = /(?:रेडी|तैयार)\s+नहीं/;

/** Marks the garments she said are finished. A garment named in the same part of the sentence counts, not a guess. */
function markReady(garments, old, said) {
  const parts = said.normalize("NFC").split(/[,।.?!]|\sऔर\s/);
  const names = (part, { item }) => bare(part).includes(bare(item).at(-1));
  const [ready, unready] = [READY, NOT_READY].map((words) => parts.filter((part) => words.test(part)));
  const anyNamed = ready.some((part) => garments.some((one) => names(part, one)));
  for (const one of garments) {
    const was = old.find(({ item }) => garmentKey(item) === garmentKey(one.item))?.ready;
    const now = anyNamed ? ready.some((part) => names(part, one)) : ready.length > 0 && (garments.length === 1 || one.ready === true);
    const not = unready.some((part) => names(part, one) || garments.length === 1);
    one.ready = !not && Boolean(was || now);
  }
}

const NEEDS_SIZE = /ढील|टाइट|छोट|बड़|लंब|ऊपर|नीच|ऊँच|कम |कसन/;

/**
 * What still has to be asked, one thing at a time, while the customer is in the shop.
 * "थोड़ी ढीली" cannot be stitched, and with several garments each one needs its own price.
 */
export function whatIsUnclear({ garments, total, noWork }) {
  for (const { item, work, ready } of garments) {
    if (ready) continue;
    if (!work.length && !noWork) return { what: "work", item };
    const job = work.find((one) => NEEDS_SIZE.test(`${one} `) && !/\d/.test(one));
    if (job) return { what: "size", item, job };
  }
  const unpriced = garments.find(({ price }) => !price);
  if (garments.length < 2 || !unpriced) return null;
  return total ? { what: "split", total } : { what: "price", item: unpriced.item };
}

function askFor({ what, item, job, total }, several) {
  if (what === "work") return several ? `${item} में क्या काम करना है?` : "इसमें क्या काम करना है?";
  if (what === "size") return `${several ? `${item}, ` : ""}${job}: कितने इंच?`;
  return what === "split" ? `कुल ${total} रुपये। हर कपड़े का अलग दाम बताइए।` : `${item}, कितने रुपये?`;
}

const REMIND = /याद|रिमाइंड|रिमाइन्ड|अलार्म/;
const HAND_OVER = /डिलीवर|डिलिवर|पहुँचा|पहुंचा|देना|देनी|देने|दे दे|चाहिए|तक|ले जा|लेने आ|आएग|आएँग/;
const HOURS = { ...SMALL, ग्यारह: 11, बारह: 12 };
const firstOf = (part) => {
  const [remind, give] = [part.search(REMIND), part.search(HAND_OVER)];
  if (remind < 0 && give < 0) return "";
  return give < 0 || (remind >= 0 && remind < give) ? "remind" : "give";
};

/**
 * Every "5 बजे" she said, and whether it is for the delivery ("give") or the reminder ("remind").
 * The words in the same part of the sentence decide, then the part after it, then the one before.
 */
export function timesSaid(said) {
  // In "याद दिला देना" the देना is not a delivery.
  const text = said.normalize("NFC").replace(/(याद|रिमाइंडर)\s+(?:\S+\s+)?(?:देना|दे देना|दे दो|दीजिए|दीजिएगा)/g, "$1");
  const clock = /(?:(सुबह|दोपहर|शाम|रात)\s+(?:को\s+|में\s+|के\s+)?)?(?:(साढ़े|सवा|पौने)\s+)?(\d{1,2}(?::\d\d)?|[\p{L}\p{M}]+)\s*बजे/gu;
  const found = [];
  for (const match of text.matchAll(clock)) {
    const [, part, extra, value] = match;
    const [digits, minute = "0"] = value.split(":");
    const spelled = Object.entries(HOURS).find(([word]) => word.normalize("NFC") === value)?.[1];
    let minutes = Math.round((/^\d/.test(digits) ? +digits : spelled ?? NaN) * 60) + +minute + ({ साढ़े: 30, सवा: 15, पौने: -15 }[extra] ?? 0);
    if (!(minutes >= 0 && minutes < 24 * 60 && minute < 60)) continue;
    // Shop hours: 3 बजे is the afternoon, 10 बजे is the morning.
    const evening = part ? part !== "सुबह" : minutes < 8 * 60;
    if (minutes < 12 * 60 && evening) minutes += 12 * 60;
    found.push({ time: `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`, from: match.index, to: match.index + match[0].length });
  }
  const breaks = /[,।.?!]|\sऔर\s/;
  return found.map(({ time, from, to }, i) => {
    const after = text.slice(to, found[i + 1]?.from).split(breaks);
    const before = text.slice(found[i - 1]?.to ?? 0, from).split(breaks);
    const kind = firstOf(after[0]) || firstOf(before.at(-1)) || firstOf(after.slice(1).join(" ")) || firstOf(before.slice(0, -1).join(" "));
    return { time, kind };
  });
}

const DAYS = { आज: 0, कल: 1, परसों: 2 };
/** The delivery day if she said it as आज, कल or परसों. The model once made कल the day after tomorrow. */
export function daySaid(said, now) {
  const text = said.normalize("NFC").replace(/(याद|रिमाइंडर)\s+(?:\S+\s+)?(?:देना|दे देना|दे दो|दीजिए|दीजिएगा)/g, "$1");
  const days = new Set();
  for (const part of text.split(/[,।.?!]|\sऔर\s/)) {
    if (!HAND_OVER.test(part) || REMIND.test(part) || /(?<!\p{L})(था|थी|थे)(?!\p{L})/u.test(part)) continue;
    // With a date or a weekday as well, it is not clear which one counts.
    if (/तारीख|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|जगह|बजाय|नहीं/.test(part)) return "";
    for (const word of part.split(/[^\p{L}\p{M}]+/u)) {
      for (const [name, add] of Object.entries(DAYS)) if (word === name.normalize("NFC")) days.add(add);
    }
  }
  return days.size === 1 ? dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + [...days][0])) : "";
}

const readTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.exec(value ?? "")?.[0] ?? "";
const sameClock = (a, b) => a.slice(3) === b.slice(3) && a.slice(0, 2) % 12 === b.slice(0, 2) % 12;

/** The time to hand the order over. A time nobody said is never written. */
function dueTimeFor(value, said, before) {
  const time = readTime(value);
  if (!said) return time;
  const times = timesSaid(said);
  const spoken = times.filter(({ kind }) => kind === "give").at(-1);
  if (spoken) return spoken.time;
  // "नहीं, 6 बजे" is about the reminder if that is the only time there is.
  if (before?.remindAt && !before.dueTime) return "";
  return times.find((one) => !one.kind && time && sameClock(one.time, time))?.time ?? "";
}

/** The reminder she asked for. If the model left it out, "3 बजे याद दिला देना" is read here instead. */
function reminderFor(value, due, said, now, dueTime = "", before = null) {
  const asked = REMIND.test(said);
  const times = timesSaid(said);
  // "Deliver at 5" is not a wish to be reminded at 5.
  if (said && !asked && (!before?.remindAt || times.some(({ kind }) => kind === "give") || before.dueTime)) return null;
  const on = (day, time) => readStamp(`${dayOf(day)} ${time}`);
  let remind = readStamp(value);
  const spoken = times.filter(({ kind }) => kind === "remind").at(-1)?.time;
  if (spoken && !(remind && sameClock(stampOf(remind).slice(11), spoken))) remind = on(remind ?? now, spoken);
  const early = /(\d+|[\p{L}\p{M}]+)\s+(घंट|मिनट)\S*\s+पहले/u.exec(said.normalize("NFC"));
  if (asked && early && due && dueTime) {
    const amount = /^\d/.test(early[1]) ? +early[1] : SPELLED.get(early[1]);
    if (amount) remind = new Date(+on(due, dueTime) - amount * (early[2] === "घंट" ? 60 : 1) * 60_000);
  } else if (!remind && asked && !/पहले/.test(said) && times.length) remind = on(now, times[0].time);
  // "Deliver tomorrow, remind me at 3" means 3 o'clock tomorrow, unless they say today.
  if (remind && due > remind && dayOf(remind) === dayOf(now) && !/आज|अभी|घंटे|मिनट|पहले/.test(said)) {
    remind = on(due, stampOf(remind).slice(11));
  }
  return remind && remind > now ? remind : null;
}

/** When to hand it over, in words: "कल, 27 दिसंबर शाम 5 बजे". */
export function sayDue({ due, dueTime }, now, language = "hi") {
  const day = due ? sayDay(due, now, language) : "";
  const time = dueTime ? sayTime(readStamp(`2000-01-01 ${dueTime}`), language) : "";
  return [day, time].filter(Boolean).join(language === "en" ? ", " : " ");
}

export const isLate = (order, now) => Boolean(order.due) && isHere(order) &&
  (order.due < dayOf(now) || (order.due === dayOf(now) && Boolean(order.dueTime) && order.dueTime < stampOf(now).slice(11)));

/**
 * Keeps only details that make sense, so a wrong guess never reaches the book.
 * said: the tailor's words. before: the draft being corrected, if there is one.
 */
export function cleanDraft(details, now, said = "", before = null) {
  // Whatever the model did not repeat stays as it was, unless she is taking something back.
  const keep = before && !CORRECTING.test(said) ? before : null;
  const dueDay = daySaid(said, now) || (readDay(details.due) ? details.due : keep?.due ?? "");
  const due = readDay(dueDay);
  const dueTime = dueTimeFor(details.due_time, said, before) || (keep?.dueTime ?? "");
  const remind = reminderFor(details.remind_at, due, said, now, dueTime, before);
  const old = before?.garments ?? [];
  const known = [...numbersSaid(said), before?.total ?? 0, before?.paid ?? 0, ...old.map(({ price }) => price)];
  const sizes = [...sizesSaid(said), ...numbersSaid(old.flatMap(({ work }) => work).join(" "))];
  const rupees = (value) => (known.includes(money(value)) ? money(value) : 0);

  const all = (Array.isArray(details.garments) ? details.garments : []).filter((one) => words(one?.item)).slice(0, 10);
  // The same garment under two names, "नीली पैंट" and "ब्लू पैंट", is one. Two alike under one name are really two.
  const given = all.filter(({ item }, i) => !all.slice(0, i).some((one) => words(one.item) !== words(item) && garmentKey(one.item) === garmentKey(item)));
  const names = given.map(({ item }) => words(item));
  const keys = names.map(garmentKey);
  const fresh = given.map(({ item, work, price, ready }) => ({
    item: words(item),
    // A garment is not work. The model once wrote the trousers as something to do to the shirt.
    work: onlySaidSizes((jobs(work) ?? []).filter((job) => !names.includes(job)), sizes),
    price: rupees(price),
    ready,
  }));

  // "एक पैंट भी है" adds to the draft. The model sometimes returns only the trousers, and the shirt must not vanish.
  const adding = /(?<!\p{L})(भी|और|साथ|दूसर[ाी])(?![\p{L}\p{M}])/u.test(said) && !CORRECTING.test(said);
  for (const one of fresh) {
    const was = old.find(({ item }) => garmentKey(item) === garmentKey(one.item));
    if (was && !one.price) one.price = was.price ?? 0;
    if (keep && was && !one.work.length) one.work = was.work ?? [];
  }
  const garments = [...(adding ? old.filter(({ item }) => !keys.includes(garmentKey(item))) : []), ...fresh];

  markReady(garments, old, said);

  const total = rupees(details.total_price) || (garments.length === old.length && keep?.total) || 0;
  const unpriced = garments.filter(({ price }) => !price);
  const rest = total - garments.reduce((sum, { price }) => sum + price, 0);
  if (unpriced.length === 1 && rest > 0) unpriced[0].price = rest;

  const heard = [...(before?.heard ?? []), said].filter(Boolean).slice(-5);
  return {
    customer: words(details.customer) ?? keep?.customer ?? "",
    garments,
    due: due ? dueDay : "",
    dueTime,
    place: (details.place ?? keep?.place) === "home" ? "home" : "shop",
    remindAt: remind ? stampOf(remind) : keep?.remindAt ?? "",
    total,
    paid: rupees(details.paid) || (keep?.paid ?? 0),
    unclear: whatIsUnclear({ garments, total, noWork: heard.some((one) => NO_WORK.test(one)) }),
    takenAt: before?.takenAt ?? stampOf(now),
    heard,
  };
}

const YES = new RegExp("^(?:(?:हाँ|हां|जी|हा|ठीक|है|सही|एकदम|बिल्कुल|बिलकुल|ओके|ओक|लिख|लो|दो|लीजिए|दीजिए|सेव|कर)[\\s,।.!]*)+$".normalize("NFC"), "u");

/** A plain yes to the unsaved order. No need to ask the model, so it is quick and never misread. */
export const isYes = (said) => YES.test(said.trim().normalize("NFC")) && !/^(?:है|कर|दो|लो|जी)$/u.test(said.trim());

const CORRECTING = /नहीं|हटा|गलत|ग़लत|छोड़|मत /;

// Words that come before का/की/के without being a customer: "कॉटन की पैंट", "साथ की शर्ट".
const NOT_A_NAME = new Set("कॉटन सिल्क रेशम ऊन लिनन डेनिम खादी मखमल साथ आज कल परसों शादी घर दुकान बाद पहले रुपये रुपए इंच दोनों सब".normalize("NFC").split(" "));

/** The customer named at the start: "सीमा का हरा लहंगा है" gives "सीमा". */
function ownerSaid(said) {
  const name = said.trim().normalize("NFC").match(/^(?:(?:और|अब|अच्छा|हाँ)[\s,]+)*([\p{L}\p{M}]+)(?:\s+(?:जी|भाई|भैया|दीदी|आंटी|अंकल|मैडम))?\s+(?:का|की|के)\s/u)?.[1];
  return name && !NOT_A_NAME.has(name) ? name : "";
}

/** Whether the words start with a customer who is not the one in the unsaved order. */
export function namesAnother(before, said) {
  const owner = ownerSaid(said);
  const known = [before?.customer, ...(before?.garments ?? []).map(({ item }) => item)].join(" ").normalize("NFC").split(" ");
  return Boolean(before?.customer && owner) && !known.includes(owner);
}

/** True if this is another customer's order while one is still unsaved, and not a corrected name. */
export function isSomeoneElse(details, before, said) {
  if (!before?.customer || !before.garments.length || CORRECTING.test(said)) return false;
  const had = before.garments.map(({ item }) => item);
  const garments = (details.garments ?? []).map(({ item }) => words(item) ?? "");
  const customer = words(details.customer);
  if (customer && customer !== before.customer) return !garments.some((item) => had.includes(item));
  // The model sometimes keeps the old name and hangs सीमा's lehenga on रोहन, so look at the words themselves.
  const isGarment = garments.join(" ").normalize("NFC").split(" ").includes(ownerSaid(said));
  return namesAnother(before, said) && !isGarment && garments.some((item) => !had.includes(item));
}

const SMALL_WORDS = new Set(bare("है हैं करना करनी करने में की का के को कर दो"));

/** Drops garments that the model copied from this customer's saved orders although nobody mentioned them now. */
export function onlyNewGarments(details, orders, before, said) {
  const heard = new Set(said.normalize("NFC").split(/[^\p{L}\p{M}]+/u));
  const mentioned = (item) => item.normalize("NFC").split(" ").every((word) => heard.has(word));
  // "Put it in the shirt order" names the shirt, but only to say where the trousers belong.
  const pointing = /उसी|वाल[ाेी]/.test(said);
  const copied = ({ item, work }) => !before?.garments.some((one) => one.item === item) &&
    orders.some((order) => order.customer === details.customer && order.item === item &&
      (!mentioned(item) || (pointing && JSON.stringify(order.work) === JSON.stringify(jobs(work) ?? []))));
  // Work copied from another order of this customer, with not one of its words spoken now, would ruin the cloth.
  const spoken = new Set(bare(said));
  const elsewhere = new Set([...orders.filter((order) => order.customer === details.customer), ...(before?.garments ?? [])]
    .flatMap(({ work }) => work ?? []));
  const invented = (job) => elsewhere.has(job) && !bare(job).some((word) => !SMALL_WORDS.has(word) && spoken.has(word));
  const garments = (details.garments ?? []).filter((one) => !copied(one)).map((one) => (
    Array.isArray(one.work) && !before?.garments.some(({ item }) => garmentKey(item) === garmentKey(one.item))
      ? { ...one, work: one.work.filter((job) => !invented(job)) } : one));
  // If nothing would be left, she said it in other words, so believe the model.
  return garments.length ? { ...details, garments } : details;
}

/** Shares one payment between orders, filling the first ones first. Anything extra stays on the last. */
function share(amount, dues) {
  let left = amount;
  return dues.map((due, i) => {
    const part = i === dues.length - 1 ? left : Math.min(left, due);
    left -= part;
    return part;
  });
}

/** One order for each garment, so each has its own number, price, status and tag. */
export function ordersFrom({ garments, paid, total, unclear, ...common }, next) {
  const parts = share(paid, garments.map(({ price }) => price));
  return garments.map(({ ready, ...garment }, i) => ({ ...common, ...garment, paid: parts[i], number: next + i, status: ready ? "ready" : "stitching" }));
}

const REMOVE = /हटा|कैंसि?ल|रद्द|मिटा|डिलीट|निकाल/;

const ALL = /दोनों|तीनों|चारों|सब|सभी|सार[ाेी]|पूर[ाेी]|और/;

/** Asks which one, if the words fit another order of the same customer just as well. */
function whichToRemove(orders, [order], heard) {
  const spoken = new Set(garmentKey(heard).split(" "));
  const fits = ({ item }) => garmentKey(item).split(" ").filter((word) => spoken.has(word)).join(" ");
  if (!fits(order) || /\d/.test(heard)) return "";
  const alike = orders.filter((one) => one.customer === order.customer && isHere(one) && fits(one) === fits(order));
  if (alike.length < 2) return "";
  const names = [...new Set(alike.map(({ item }) => item))];
  return names.length > 1
    ? `कौन सा हटाऊँ: ${names.join(" या ")}?`
    : `${order.customer} के ऐसे ${alike.length} ऑर्डर हैं। स्क्रीन पर सही वाले का हटाने का बटन दबाइए।`;
}

const HOW_MUCH = "कितने रुपये? फिर से बताइए।";

/** The same news about one or more orders: "Rohan took both", "Rohan paid 500". */
export function changeOrders(orders, given, now, heard = "") {
  const wanted = (given.numbers ?? []).map(Number);
  const chosen = orders.filter(({ number }) => wanted.includes(number));
  if (!chosen.length) return { orders, ask: "वह ऑर्डर नहीं मिला। किसका है?" };
  // The model may pick the right order but forget to say that it is to be removed.
  const only = Object.entries(given).every(([name, value]) => name === "numbers" || value == null || value === "" || value.length === 0);
  if (only && REMOVE.test(heard) && !/याद|रिमाइंड/.test(heard)) given = { ...given, status: "cancelled" };
  const which = given.status === "cancelled" && (chosen.length === 1 || !ALL.test(heard)) && whichToRemove(orders, chosen, heard);
  if (which) return { orders, ask: which };
  if (chosen.length === 1) {
    const { order, said, ask } = changeOrder(chosen[0], given, now, heard);
    if (ask || !said.length) return { orders, ask: ask ?? "क्या बदलना है, फिर से बताइए।" };
    return { orders: orders.map((one) => (one === chosen[0] ? order : one)), said: `${order.customer}, ${order.item}: ${said.join(", ")}।` };
  }

  if (new Set(chosen.map(({ customer }) => customer)).size > 1) return { orders, ask: "किसके ऑर्डर की बात है?" };
  const { price, work, paid_now: amount, ...same } = given;
  if (money(price) || work?.length) return { orders, ask: "किस कपड़े की बात है?" };
  const paid = money(amount) ?? 0;
  const dues = chosen.map(owed);
  const all = dues.reduce((sum, due) => sum + due, 0);
  if (paid && !numbersSaid(heard).includes(paid) && (numbersSaid(heard).length || paid !== all)) return { orders, ask: HOW_MUCH };
  const parts = share(paid, dues);
  const changed = new Map(chosen.map((order, i) => [order, changeOrder(order, { ...same, paid_now: parts[i] }, now, heard, true)]));
  const results = [...changed.values()];
  if (!results.some(({ said }) => said.length)) return { orders, ask: "क्या बदलना है, फिर से बताइए।" };

  const after = results.reduce((sum, { order }) => sum + owed(order), 0);
  const news = new Set(results.flatMap(({ news: one }) => one));
  if (paid) news.add(`${paid} रुपये मिले लिख दिए, अब कुल ${after ? `${after} रुपये बाकी हैं` : "कुछ बाकी नहीं"}`);
  return {
    orders: orders.map((order) => changed.get(order)?.order ?? order),
    said: `${chosen[0].customer}, ${chosen.map(({ item }) => item).join(" और ")}: ${[...news].join(", ")}।`,
  };
}

/** Returns the changed order and what changed, in words. An amount that was not said is asked for. */
export function changeOrder(order, given, now, heard = "", amountChecked = false) {
  // The model sometimes repeats what is already written. Only real changes count.
  const details = { ...given };
  if (money(details.price) === order.price) delete details.price;
  if (details.due) details.due = daySaid(heard, now) || details.due;
  if (details.due === order.due) delete details.due;
  if (details.remind_at === order.remindAt) delete details.remind_at;
  if (JSON.stringify(details.work) === JSON.stringify(order.work)) delete details.work;
  // "It has to be delivered tomorrow" is a plan, so it must not mark the order as done.
  if (/(ना|नी|ने) है/.test(heard) && !/गया|गई|गए|दिया|दी है|लिया|चुक|तैयार|रेडी|बन/.test(heard)) delete details.status;

  const next = { ...order };
  const said = [];
  const log = [];
  const note = (what, value) => log.push({ at: stampOf(now), what, value });
  const numbers = numbersSaid(heard);
  const paidAll = amountChecked || (!numbers.length && money(details.paid_now) === owed(order));
  if ((money(details.paid_now) && !paidAll && !numbers.includes(money(details.paid_now))) ||
      (money(details.price) && !numbers.includes(money(details.price)))) {
    return { order, said, ask: HOW_MUCH };
  }
  if (STATUS.includes(details.status) && details.status !== order.status) {
    next.status = details.status;
    note("status", next.status);
    said.push({ stitching: order.status === "cancelled" ? "वापस ले आई" : "फिर से सिलाई में लिख दिया", ready: "तैयार लिख दिया", delivered: "दे दिया लिख दिया",
      cancelled: order.paid ? `ऑर्डर हटा दिया। ${order.paid} रुपये पहले मिल चुके थे` : "ऑर्डर हटा दिया" }[details.status]);
    if (!isHere(next)) next.remindAt = "";
  }
  if (money(details.price)) { next.price = money(details.price); note("price", next.price); said.push(`दाम ${next.price} रुपये लिख दिया`); }
  if (money(details.paid_now)) {
    next.paid = (order.paid ?? 0) + money(details.paid_now);
    note("paid", money(details.paid_now));
    said.push(`${money(details.paid_now)} रुपये मिले लिख दिए, अब ${owed(next) ? `${owed(next)} रुपये बाकी हैं` : "कुछ बाकी नहीं"}`);
  }
  if (readDay(details.due)) { next.due = details.due; note("due", next.due); said.push(`तारीख ${sayDay(details.due, now)} कर दी`); }
  const dueTime = dueTimeFor(details.due_time, heard, order);
  if (dueTime && dueTime !== order.dueTime) {
    next.dueTime = dueTime;
    note("time", dueTime);
    said.push(`देने का समय ${sayDue({ dueTime }, now)} लिख दिया`);
  }
  const remind = reminderFor(details.remind_at, readDay(next.due), heard, now, next.dueTime, order);
  if (remind) {
    next.remindAt = stampOf(remind);
    note("remind", next.remindAt);
    said.push(`${sayDay(dayOf(remind), now)} ${sayTime(remind)} याद दिला दूँगी`);
  }
  const work = onlySaidSizes(jobs(details.work) ?? [], [...sizesSaid(heard), ...numbersSaid(order.work.join(" "))]);
  if (work.length) { next.work = work; next.tagOld = true; note("work", work); said.push("काम बदल दिया, नया टैग लगाइए"); }
  if (log.length) next.log = [...(order.log ?? []), ...log];
  // Without the money, which is said once for everyone when several orders change together.
  return { order: next, said, news: said.filter((one) => !/रुपये मिले/.test(one)) };
}

/** Read back from the saved details themselves, so she hears exactly what is written. */
export function readBack({ customer, garments, due, dueTime, place, remindAt, paid, unclear }, now) {
  const remind = readStamp(remindAt);
  const several = garments.length > 1;
  const all = garments.reduce((sum, { price }) => sum + price, 0);
  const left = paid ? `, ${Math.max(0, all - paid)} बाकी` : "";
  return [
    ...(several
      ? [`${customer} के ${garments.length} कपड़े।`, ...garments.map(({ item, work, price, ready }) =>
        `${item}${ready ? ", तैयार है" : work.length ? `, ${work.join(", ")}` : ""}${price ? `, ${price} रुपये` : ""}।`)]
      : garments.map(({ item, work, ready }) => `${customer}, ${item}।${ready ? " तैयार है।" : work.length ? ` ${work.join(", ")}।` : ""}`)),
    due || dueTime ? `${sayDue({ due, dueTime }, now)} ${place === "home" ? "घर पहुँचाना है" : dueTime ? "देना है" : "को देना है"}।`.replace("आज को", "आज") : "",
    all && garments.every(({ price }) => price) ? `${several ? "कुल " : ""}${all} रुपये${left}।` : "",
    remind ? `${sayDay(dayOf(remind), now)} ${sayTime(remind)} याद दिलाऊँगी।` : "",
    unclear ? askFor(unclear, several) : "ठीक है?",
  ].filter(Boolean).join(" ");
}

const finished = (order) => order.status === "delivered" && !owed(order);

/** The lists on the screen. An order can be in more than one: ready, and money due. */
export const LISTS = {
  open: (order) => !finished(order) && order.status !== "cancelled",
  ready: (order) => order.status === "ready",
  money: (order) => owed(order) > 0,
  finished,
  removed: (order) => order.status === "cancelled",
};

/**
 * Orders under the day they were taken (newest first) or the day they are due (soonest first).
 * day is a date, "late", or "" when it is not known.
 */
export function groupByDay(orders, by, now) {
  const dayFor = (order) => {
    if (by === "taken") return (order.takenAt ?? "").slice(0, 10);
    return isLate(order, now) ? "late" : order.due;
  };
  const groups = new Map();
  for (const order of orders) groups.set(dayFor(order), [...(groups.get(dayFor(order)) ?? []), order]);
  const place = (day) => (day === "late" ? "0" : day || (by === "taken" ? "0" : "9"));
  const newest = (a, b) => (b.takenAt ?? "").localeCompare(a.takenAt ?? "") || a.number - b.number;
  const soonest = (a, b) => (a.due || "").localeCompare(b.due || "") || (a.dueTime || "99").localeCompare(b.dueTime || "99") || a.number - b.number;
  return [...groups]
    .sort(([a], [b]) => (by === "taken" ? place(b).localeCompare(place(a)) : place(a).localeCompare(place(b))))
    .map(([day, list]) => ({ day, orders: list.sort(by === "taken" ? newest : soonest) }));
}

const sayStamp = (stamp, now) => {
  const date = readStamp(stamp);
  return date ? `${stamp} (${sayDay(dayOf(date), now)} ${sayTime(date)})` : "";
};

/** The book as the model reads it. Days and money are worked out here, not guessed there. */
export function describeOrders(orders, now) {
  const open = orders.filter(LISTS.open);
  const lines = open.map((order) => [
    `number ${order.number}`, order.customer, order.item, `status: ${order.status}`,
    `taken: ${order.takenAt ? `${order.takenAt} (${sayDay(order.takenAt.slice(0, 10), now)})` : "not known"}`,
    `due: ${order.due ? `${order.due} (${sayDay(order.due, now)})` : "not said"}`,
    `delivery time: ${order.dueTime ? `${order.dueTime} (${sayDue({ dueTime: order.dueTime }, now)})` : "not said"}`,
    `reminder: ${sayStamp(order.remindAt, now) || "none"}`,
    order.place === "home" ? "take to customer's home" : "customer collects",
    owed(order) ? `still owed: ₹${owed(order)}` : order.price ? "paid in full" : "price not said", `work: ${order.work.join("; ") || "not said"}`,
  ].join(" | "));
  for (const [customer, theirs] of Map.groupBy(open, (order) => order.customer)) {
    if (theirs.length < 2) continue;
    lines.push(`${customer} has ${theirs.length} orders: ${theirs.map(({ number, item }) => `${number} (${item})`).join(", ")}. ` +
      `Owed for all of them: ₹${theirs.reduce((sum, order) => sum + owed(order), 0)}`);
  }
  const removed = orders.filter(LISTS.removed).slice(-10);
  const owing = [...Map.groupBy(open.filter(LISTS.money), (order) => order.customer)]
    .map(([customer, theirs]) => `${customer} ₹${theirs.reduce((sum, order) => sum + owed(order), 0)}`);
  if (owing.length) lines.push(`Only these customers still owe money: ${owing.join(", ")}`);
  if (lines.length) lines.push(`Total still owed by everyone: ₹${open.reduce((sum, order) => sum + owed(order), 0)}`);
  const today = orders.filter((order) => order.takenAt?.startsWith(dayOf(now)) && order.status !== "cancelled").length;
  if (today) lines.push(`Orders taken today (आज), finished ones included: ${today}`);
  if (removed.length) lines.push(`Removed by the tailor, so not orders any more and nothing is owed for them: ${removed.map(({ number, customer, item }) => `number ${number} ${customer} ${item}`).join("; ")}`);
  return lines.join("\n");
}

export function describeNow(now) {
  const day = (add) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
  const name = (date) => `${date.toLocaleDateString("en", { weekday: "long" })} ${dayOf(date)}`;
  return `${stampOf(now)}. Today (आज) ${name(day(0))}. Next days: ${[1, 2, 3, 4, 5, 6, 7].map((n) => name(day(n))).join(", ")}`;
}

/** What a worker told the tag. Returns the changed orders and what to say aloud, or nothing if it is no news. */
export function workerSaid(orders, { key, kind, words: said, hindi, at }, now) {
  const order = orders.find((one) => one.key === key && isHere(one));
  if (!order) return { orders };
  const status = { done: "ready", undone: "stitching" }[kind];
  if (status && order.status === status) return { orders };
  // Once it is finished, "the collar is left" is old news.
  const next = status ? { ...changeOrder(order, { status }, now).order, ...(kind === "done" ? { notes: [] } : {}) }
    : { ...order, notes: [...(order.notes ?? []), { at: stampOf(new Date(at)), said, hindi }].slice(-5) };
  const news = { done: "तैयार है", undone: "अभी पूरा नहीं हुआ" }[kind] ?? hindi;
  return { orders: orders.map((one) => (one === order ? next : one)), said: `कारीगर ने बताया। ${order.customer}, ${order.item}: ${/[।?!]$/.test(news) ? news : `${news}।`}` };
}

/** "शाम 5 बजे घर पहुँचाना है", so the reminder also tells by when. */
export function sayReminder(order, now) {
  const when = order.due || order.dueTime ? sayDue(order, now) : "";
  const task = order.place === "home" ? "घर पहुँचाना है" : when ? "देना है" : "";
  return `याद दिला रही हूँ: ${[`${order.customer}, ${order.item}`, [when, task].filter(Boolean).join(" ")].filter(Boolean).join(", ")}।`;
}

export const dueReminders = (orders, now) =>
  orders.filter((order) => order.remindAt && isHere(order) && readStamp(order.remindAt) <= now);
