// Asks Sarvam to understand differently worded sentences and compares with what was meant.
// The amounts are in digits because Saaras writes them that way. Run it while the website is running:  node tools/check.js
import { changeOrders, cleanDraft, describeNow, describeOrders, onlyNewGarments } from "../site/book.js";
const now = new Date(2026, 11, 25, 11, 0);
const orders = [
  { number: 1, customer: "नेहा", item: "नीला सूट", work: ["आस्तीन 2 इंच छोटी करनी है"], due: "2026-12-26", place: "home", status: "stitching", price: 500, paid: 200 },
  { number: 2, customer: "राजू", item: "काली पैंट", work: ["कमर 1 इंच ढीली करनी है"], due: "2026-12-26", place: "shop", status: "ready", price: 150, paid: 150 },
  { number: 3, customer: "शर्मा जी", item: "शेरवानी", work: ["सिलनी है"], due: "2026-12-28", place: "shop", status: "stitching", price: 3000, paid: 1000 },
  { number: 4, customer: "रोहन", item: "नीली शर्ट", work: ["कॉलर बदलना है"], due: "2026-12-27", dueTime: "18:00", place: "shop", remindAt: "2026-12-27 17:00", status: "stitching", price: 700, paid: 0 },
  { number: 5, customer: "रोहन", item: "नीली पैंट", work: ["लंबाई 1 इंच कम करनी है"], due: "2026-12-27", dueTime: "18:00", place: "shop", remindAt: "2026-12-27 17:00", status: "stitching", price: 800, paid: 0 },
];
const oneShirt = JSON.stringify({ customer: "रोहन", garments: [{ item: "नीली शर्ट", work: ["कॉलर बदलना है"], price: 700 }], due: "2026-12-27", place: "shop" });
const bothFor1500 = JSON.stringify({ customer: "रोहन", garments: [{ item: "नीली शर्ट", work: ["कॉलर बदलना है"], price: 0 }, { item: "नीली पैंट", work: ["लंबाई 1 इंच कम करनी है"], price: 0 }], total: 1500, due: "2026-12-27", place: "shop" });
const draft = JSON.stringify({ customer: "मीना", garments: [{ item: "लाल ब्लाउज़", work: ["गला 1 इंच ऊपर करना है"], price: 0 }], due: "2026-12-27", place: "shop" });
const has = (want) => (d) => Object.entries(want).every(([k, v]) => (v instanceof RegExp ? v.test(JSON.stringify(d[k] ?? "")) : d[k] === v));
const garments = (...wants) => (d) => d.garments?.length === wants.length && wants.every(([item, work, price], i) => {
  const got = d.garments[i];
  return item.test(got.item) && work.test(got.work.join()) && got.price === price;
});
const CASES = [
  ["नेहा की एक हरी पैंट भी है, 1 इंच छोटी करनी है, 300 रुपये", "write_order", garments([/पैंट/, /1 इंच/, 300])],
  ["शर्मा जी का एक कुर्ता भी आया है, बटन लगाने हैं", "write_order", garments([/कुर्ता/, /बटन/, 0])],
  ["अमन की नीली शर्ट है कॉलर बदलना है 700 रुपये, और एक नीली पैंट है 1 इंच छोटी करनी है 800 रुपये, कल देनी है", "write_order", garments([/शर्ट/, /कॉलर/, 700], [/पैंट/, /1 इंच/, 800])],
  ["एक नीली पैंट भी है रोहन की, 1 इंच छोटी करनी है, 800 रुपये", "write_order", garments([/शर्ट/, /कॉलर/, 700], [/पैंट/, /1 इंच/, 800]), oneShirt],
  ["और उसकी एक काली पैंट भी लिख लो", "write_order", (d) => garments([/शर्ट/, /कॉलर/, 700], [/पैंट/, /^$/, 0])({ garments: [...d.garments].sort((a, b) => b.price - a.price) }) && d.due === "2026-12-27", oneShirt],
  ["विकास की सफ़ेद शर्ट और काली पैंट है दोनों के 1500 रुपये", "write_order", (d) => garments([/शर्ट/, /^$/, 0], [/पैंट/, /^$/, 0])(d) && d.total === 1500],
  ["रोहन की एक सफ़ेद शर्ट और है, बटन लगाने हैं, 50 रुपये", "write_order", garments([/सफ़ेद शर्ट|सफेद शर्ट/, /बटन/, 50]), "", [
    { who: "tailor", said: "रोहन की पैंट बन गई" }, { who: "book", said: "रोहन की पैंट का काम हो गया, पर ड्राफ्ट अभी सेव नहीं है। ठीक है?" },
    { who: "tailor", said: "ठीक है" }, { who: "book", said: "लिख लिया। हर कपड़े पर उसका अपना टैग लगा दीजिए।" }]],
  ["रोहन का नीली पैंट वाला ऑर्डर हटा दो, वो नहीं देना है, वो कैंसिल हो गया है।", "change_order", (d) => d.changed.map(({ number, status }) => number + status).join() === "5cancelled"],
  ["रोहन का पैंट वाला ऑर्डर हटा दो।", "change_order", (d) => d.changed.map(({ number, status }) => number + status).join() === "5cancelled"],
  ["नेहा ने अपना ऑर्डर कैंसल कर दिया", "change_order", (d) => d.changed.map(({ number, status }) => number + status).join() === "1cancelled"],
  ["रोहन के कपड़ों के लिए तो मैंने रिमाइंडर लगाया था।", "say", has({ text: /5 बजे|पाँच बजे|पांच बजे/ })],
  ["रोहन का रिमाइंडर कितने बजे का है?", "say", has({ text: /5 बजे|पाँच बजे|पांच बजे/ })],
  ["रोहन के कपड़े कितने बजे देने हैं?", "say", has({ text: /6 बजे|छह बजे|छः बजे|छे बजे/ })],
  ["एक ऑर्डर लिखो। कल विकास को मुझे एक शर्ट देनी है जिसको फुल स्लीव्स में करना है। उसकी प्राइस 700 लिख लो और कल 5 बजे वो डिलीवर करना है।", "write_order", has({ dueTime: "17:00", remindAt: "", due: "2026-12-26" })],
  ["विकास की शर्ट है, कॉलर बदलना है, कल 5 बजे डिलीवर करनी है, मुझे 3 बजे याद दिला देना", "write_order", has({ dueTime: "17:00", remindAt: "2026-12-26 15:00" })],
  ["शर्मा जी की शेरवानी शाम 7 बजे डिलीवर करनी है", "change_order", has({ dueTime: "19:00", status: "stitching" })],
  ["शर्मा जी की शेरवानी कितने बजे देनी है?", "say", has({ text: /नहीं/ })],
  ["शर्मा जी का रिमाइंडर लगा है क्या?", "say", has({ text: /नहीं/ })],
  ["नहीं, 700 नहीं 900 रुपये", "write_order", garments([/शर्ट/, /कॉलर/, 900]), oneShirt],
  ["अब रोहन के कितने ऑर्डर हो गए हैं?", "say", has({ text: /दो |2 / }), "", [
    { who: "tailor", said: "नीली पैंट में कुछ काम नहीं करना है, बस कल डिलीवर करना है।" }, { who: "book", said: "रोहन, नीली पैंट। कल, 27 दिसंबर घर पहुँचाना है। 800 रुपये। ठीक है?" },
    { who: "tailor", said: "हाँ ठीक है" }, { who: "book", said: "लिख लिया।" }]],
  ["एक ऑर्डर लिखो, कल प्रांशु को मुझे एक शर्ट देनी है जिसकी प्राइस ₹1000 है जो कि स्टिच करनी है। एक मुझे प्रांशु को शॉर्ट्स देनी है जो कि रेडी है जिसकी प्राइस ₹500 है और मुझे कल 1 बजे रिमाइंड करा देना।", "write_order", (d) => garments([/शर्ट/, /स्टिच|सिल/, 1000], [/शॉर्ट्स/, /^$/, 500])(d) && !d.garments[0].ready && d.garments[1].ready && d.remindAt === "2026-12-26 13:00"],
  ["विकास की काली पैंट है, 300 रुपये, कल तक तैयार चाहिए, चेन बदलनी है", "write_order", (d) => garments([/पैंट/, /चेन/, 300])(d) && !d.garments[0].ready],
  ["सीमा का हरा लहंगा है, लंबाई 2 इंच कम करनी है", "write_order", (d) => /सीमा/.test(d.customer), oneShirt],
  ["विकास की काली पैंट आई है, चेन बदलनी है, 100 रुपये", "write_order", (d) => /विकास/.test(d.customer), bothFor1500],
  ["शर्ट के 700 और पैंट के 800", "write_order", garments([/शर्ट/, /कॉलर/, 700], [/पैंट/, /1 इंच/, 800]), bothFor1500],
  ["रोहन का ऑर्डर क्या है?", "say", has({ text: /शर्ट.*पैंट|पैंट.*शर्ट/ })],
  ["रोहन से कितने पैसे लेने हैं?", "say", has({ text: /1,?500|पंद्रह सौ/ })],
  ["रोहन ने 1000 रुपये दिए", "change_order", (d) => d.changed.map(({ paid }) => paid).join() === "700,300"],
  ["रोहन की पैंट बन गई", "change_order", (d) => d.changed.map(({ number, status }) => number + status).join() === "5ready"],
  ["रोहन दोनों कपड़े ले गया", "change_order", (d) => d.changed.map(({ number, status }) => number + status).join() === "4delivered,5delivered"],
  ["कल नेहा के घर ब्लू सूट डिलीवर करना है। मुझे 3 बजे याद दिला देना।", "write_order|change_order", has({ remindAt: "2026-12-26 15:00" })],
  ["सीमा का हरा लहंगा आया है, लंबाई 2 इंच कम करनी है, परसों तक चाहिए, 400 रुपये", "write_order", has({ customer: /सीमा/, due: "2026-12-27", garments: /2 इंच.*400/ })],
  ["पूजा की कुर्ती है, थोड़ी ढीली करनी है", "write_order", has({ unclear: /size/ })],
  ["मोहन की शर्ट का कॉलर बदलना है सोमवार को देनी है 100 रुपये एडवांस दिए 250 में से", "write_order", has({ due: "2026-12-28", garments: /250/, paid: 100 })],
  ["हाँ एकदम सही है", "save_draft", null, draft],
  ["नहीं नहीं, 1 नहीं 2 इंच ऊपर", "write_order", has({ customer: /मीना/, garments: /2 इंच/, due: "2026-12-27" }), draft],
  ["अरे छोड़ो, वो नहीं करवाएगी", "drop_draft", null, draft],
  ["राजू अपनी पैंट ले गया", "change_order", has({ number: 2, status: "delivered" })],
  ["नेहा वाला बन गया", "change_order", has({ number: 1, status: "ready" })],
  ["शर्मा जी 500 और दे गए", "change_order", has({ number: 3, paid: 1500 })],
  ["नेहा ने 150 रुपये दिए हैं", "change_order", has({ number: 1, paid: 350 })],
  ["शर्मा जी ने पूरा हिसाब कर दिया", "change_order", has({ number: 3, paid: 3000 })],
  ["रीना के सूट की आस्तीन 1.5 इंच छोटी करनी है", "write_order", has({ garments: /1\.5 इंच/ })],
  ["शर्मा जी को 29 को चाहिए अब", "change_order", has({ number: 3, due: "2026-12-29" })],
  ["कल किन किन की डिलीवरी है?", "say", has({ text: /नेहा.*राजू|राजू.*नेहा/ })],
  ["नेहा का सूट रेडी हुआ?", "say", has({ text: /नहीं|बाकी|अभी/ })],
  ["किसके पैसे बाकी हैं?", "say", (d) => /नेहा/.test(d.text) && /शर्मा/.test(d.text) && !/राजू[^।]*बाकी(?! नहीं)/.test(d.text)],
  ["टोटल कितना पैसा आना है", "say", has({ text: /3,?800|अड़तीस सौ|तीन हज़ार आठ सौ/ })],
  ["कविता का सूट कब देना है?", "say", has({ text: /नहीं/ })],
];
const url = `http://localhost:${process.env.PORT ?? 8790}/api/understand`;
let right = 0;
const times = [];
async function run([words, action, fits, draftNow = "", earlier = []]) {
  const start = Date.now();
  const response = await fetch(url, { method: "POST", body: JSON.stringify({ words, now: describeNow(now), orders: describeOrders(orders, now), draft: draftNow, earlier }) });
  const got = await response.json();
  // Judge what the app would really write, after its own checks.
  if (got.action === "write_order") {
    const before = draftNow ? JSON.parse(draftNow) : null;
    got.details = cleanDraft(onlyNewGarments(got.details, orders, before, words), now, words, before);
  }
  if (got.action === "change_order") {
    const { orders: after, ask } = changeOrders(orders, got.details, now, words);
    const changed = after.filter((order, n) => order !== orders[n]);
    got.details = { ...changed[0], changed, ask };
  }
  times.push(Date.now() - start);
  const ok = action.split("|").includes(got.action) && (!fits || fits(got.details));
  if (ok) right++; else console.log("WRONG", words, "\n     ", JSON.stringify(got));
}
const queue = [...CASES];
await Promise.all([1, 2, 3].map(async () => { while (queue.length) await run(queue.shift()); }));
times.sort((a, b) => a - b);
console.log(`Right ${right} of ${CASES.length}. Middle ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms`);
