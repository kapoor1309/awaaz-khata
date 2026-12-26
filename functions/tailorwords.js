// Translators read these everyday tailoring words wrongly: मोहरी (leg opening) became "mustard seeds".
// Swapped for the English words that tailors also use, the same translators get them right.
const WORDS = {
  "बाज़ू|बाजू|आस्तीन|बाँह|बांह": "स्लीव",
  "गला|गले": "नेकलाइन",
  "मोहरी|मुहरी": "बॉटम",
  "तुरपाई|तुरपन": "हाथ से हेमिंग",
  "चेन": "ज़िप",
  "काज": "बटनहोल",
  "अस्तर": "लाइनिंग",
  "चुन्नट|चुन्नटें": "प्लीट्स",
  "घेर|घेरा": "नीचे की चौड़ाई",
};
const PATTERNS = Object.entries(WORDS).map(([hindi, plain]) =>
  [new RegExp(`(?<![\\p{L}\\p{M}])(?:${hindi.normalize("NFC")})(?![\\p{L}\\p{M}])`, "gu"), plain]);

// "छोटी करनी है" came out as "should be 2 inches short". As an order, "छोटी करें", it is "shorten by 2 inches".
const VERBS = "कर|बदल|सिल|काट|जोड़|निकाल|खोल|रख|मोड़|डाल|लगा|बना|बढ़ा|घटा|हटा".normalize("NFC");
const TO_BE_DONE = new RegExp(`(?<![\\p{L}\\p{M}])(${VERBS})(?:ना|नी|ने) (?:है|हैं)(?![\\p{L}\\p{M}])`, "gu");
const asOrder = (text) => text.replace(TO_BE_DONE, (_, verb) => verb + (verb.endsWith("ा") ? "एँ" : "ें"));

// "बटन लगाने हैं" became "press the button".
const sewButtons = (text) => text.replace(/बटन लगा(?:ना|ने) (?:है|हैं)/gu, "कपड़े पर बटन सिल दें");

export const plainWords = (text) =>
  asOrder(PATTERNS.reduce((changed, [pattern, plain]) => changed.replace(pattern, plain), sewButtons(text.normalize("NFC"))));
