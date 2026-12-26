import test from "node:test";
import assert from "node:assert/strict";
import { whatSlipped } from "../functions/slips.js";

const order = (item, ...work) => ({ garments: [{ item, work }] });

test("an old garment written in place of the new one is caught", () => {
  const slip = whatSlipped(order("नीली पैंट", "1 इंच छोटी करनी है"), "रोहन की एक सफ़ेद शर्ट और है, बटन लगाने हैं");
  assert.equal(slip.wrongGarment, true);
  assert.match(slip.note, /शर्ट/);
});
test("forgotten work is caught, but the garment is right", () => {
  const slip = whatSlipped(order("कुर्ता"), "शर्मा जी का एक कुर्ता भी आया है, बटन लगाने हैं");
  assert.equal(slip.wrongGarment, false);
  assert.match(slip.note, /work/);
});
test("a right order is left alone", () => {
  assert.equal(whatSlipped(order("सफेद शर्ट", "बटन लगाने हैं"), "रोहन की सफ़ेद शर्ट है, बटन लगाने हैं"), null);
  assert.equal(whatSlipped(order("शर्ट", "सफ़ेद बटन लगाने हैं"), "शर्ट पर सफ़ेद बटन लगाने हैं"), null);
  assert.equal(whatSlipped(order("नीली पैंट"), "शर्ट नहीं, नीली पैंट है"), null);
  assert.equal(whatSlipped(order("नीली पैंट"), "जो रोहन का शर्ट वाला ऑर्डर था, उसी में ये वाला ऑर्डर डाल दो।"), null);
  assert.equal(whatSlipped(order("नीला सूट", "गला 1 इंच ऊपर करना है"), "500 रुपये"), null);
});
test("a correction that changed nothing is caught", () => {
  const before = { garments: [{ item: "लाल ब्लाउज़", work: ["गला 1 इंच ऊपर करना है"], price: 0 }], due: "2026-12-27", remindAt: "", total: 0, paid: 0 };
  const same = { garments: [{ item: "लाल ब्लाउज़", work: ["गला 1 इंच ऊपर करना है"] }], due: "2026-12-27" };
  const fixed = { ...same, garments: [{ item: "लाल ब्लाउज़", work: ["गला 2 इंच ऊपर करना है"] }] };
  assert.match(whatSlipped(same, "नहीं नहीं, 1 नहीं 2 इंच ऊपर", before).note, /unchanged/);
  assert.equal(whatSlipped(fixed, "नहीं नहीं, 1 नहीं 2 इंच ऊपर", before), null);
  assert.equal(whatSlipped({ ...same, remind_at: "2026-12-27 17:00" }, "5 बजे याद दिलाना", before), null);
});
test("another garment is not hidden behind an unchanged draft", () => {
  const before = { ...order("नीली शर्ट", "कॉलर बदलना है"), due: "" };
  assert.equal(whatSlipped(before, "सीमा का हरा लहंगा है, लंबाई 2 इंच कम करनी है", before).wrongGarment, true);
});
