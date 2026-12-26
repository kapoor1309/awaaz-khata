// The model sometimes copies an old garment, or forgets the work. What was spoken shows it.
const plain = (text) => String(text ?? "").normalize("NFD").replace(/\u093c/g, "");
const tokens = (text) => plain(text).split(/[^\p{L}\p{M}]+/u).filter(Boolean);

const GARMENTS = new Set(tokens("शर्ट पैंट कुर्ता कुर्ती सूट ब्लाउज़ लहंगा साड़ी सलवार पजामा पाजामा जींस फ्रॉक कोट जैकेट शेरवानी स्कर्ट गाउन"));
const COLOUR = /^(?:नील|काल|पील|हर)[ाीे]$|^(?:लाल|सफेद|गुलाबी|भूरा|भूरी|भूरे|नारंगी|बैंगनी)$/u;
const JOB = /(?:कर|बदल|लगा|लगवा|सिल|काट)(?:ना|नी|ने)$/u;
const CORRECTING = /नही|हटा|गलत|छोड/;

/** True if a number was said about the unsaved order and the "corrected" order is the same as before. */
function nothingChanged(details, before, words) {
  if (!before || !/\d/.test(words)) return false;
  const facts = (order) => JSON.stringify([
    (order.garments ?? []).map(({ item, work, price, ready }) => [item, work ?? [], price || 0, Boolean(ready)]),
    order.due || "", order.due_time || order.dueTime || "", order.remind_at || order.remindAt || "", order.total_price || order.total || 0, order.paid || 0,
  ]);
  return facts(details) === facts(before);
}

const SAME = "It repeated the draft unchanged, but the message changes something. In '1 नहीं 2' the right number is 2.";

/** What was said but is missing from the written order. Null if nothing is. */
export function whatSlipped(details, words, before = null) {
  const { garments } = details;
  // "Put it in the same order as the shirt" names the shirt only to point at it.
  if (CORRECTING.test(plain(words)) || /उसी/.test(words)) {
    return nothingChanged(details, before, words) ? { wrongGarment: false, note: SAME } : null;
  }
  const list = Array.isArray(garments) ? garments : [];
  const heard = tokens(words);
  const items = new Set(list.flatMap((one) => tokens(one?.item)));
  const all = new Set([...items, ...list.flatMap((one) => tokens([one?.work].flat().join(" ")))]);

  const named = heard.filter((word) => GARMENTS.has(word));
  const missing = [...named.filter((word) => !items.has(word)), ...heard.filter((word) => COLOUR.test(word) && !all.has(word))];
  const noWork = !list.some((one) => one?.ready) && heard.some((word) => JOB.test(word)) && !list.some((one) => [one?.work].flat().some(Boolean));
  const same = nothingChanged(details, before, words);
  if (!missing.length && !noWork && !same) return null;
  return {
    // Not one garment that was named is in the order, so it is about something else.
    wrongGarment: named.length > 0 && !named.some((word) => items.has(word)),
    note: [
      missing.length ? `These spoken words are missing from the garments: ${[...new Set(missing)].join(", ")}.` : "",
      noWork ? "The work that was spoken is missing." : "",
      same ? SAME : "",
    ].filter(Boolean).join(" "),
  };
}
