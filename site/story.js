// The made-up order in the "See how it works" story, and everything said in it.
export const ORDER = { number: 7, item: "नीला सूट", work: ["आस्तीन 2 इंच छोटी करनी है"], due: "" };

const APP = "ritu_hi_conversation";
export const VOICES = {
  tailor: {
    text: "नेहा का नीला सूट है। आस्तीन दो इंच छोटी करनी है। कल घर पहुँचाना है। पाँच सौ रुपये।",
    language: "hi-IN", speaker: "kavya_hi_conversational",
  },
  book: { text: "नेहा, नीला सूट। आस्तीन 2 इंच छोटी करनी है। कल घर पहुँचाना है। 500 रुपये। ठीक है?", language: "hi-IN", speaker: APP },
  saved: { text: "लिख लिया। यह टैग कपड़े पर लगा दीजिए।", language: "hi-IN", speaker: APP },
  worker: { text: "2 ইঞ্চি ছোট করে স্লিভটা সেলাই করো।", language: "bn-IN", speaker: APP },
};

export const STORY = {
  en: {
    title: "How it works", play: "Play the story", next: "Next", again: "Play again", tryIt: "Try it yourself", openTag: "Open this tag",
    steps: ["The tailor speaks the order", "The app writes it down and reads it back", "It makes a tag for the cloth", "The worker scans it and hears Bengali"],
    intro: "A tailor who speaks Hindi. A worker who speaks Bengali. One blue suit. Turn your sound on.",
    said: [
      "“This is Neha's blue suit. Make the sleeves 2 inches shorter. Deliver it home tomorrow. 500 rupees.”",
      "“Neha, blue suit. Sleeves 2 inches shorter. Deliver home tomorrow. 500 rupees. Is that right?”",
      "“Saved. Attach this tag to the cloth.”",
      "“Stitch the sleeve 2 inches shorter.”",
    ],
    card: { name: "Neha: Blue suit", work: "The sleeve needs to be 2 inches shorter", facts: ["Tomorrow, deliver to home", "₹500 due"] },
    tag: "Tag 7: Blue suit", tagNote: "This one is real: scan it with your phone. The customer's name and the price are not on it.",
    end: "The worker can choose from 10 languages. Nobody had to read, type or share a language.",
    note: "A made-up order. The voices were recorded with Sarvam's Bulbul.",
  },
  hi: {
    title: "यह कैसे चलता है", play: "कहानी चलाएँ", next: "आगे", again: "फिर से चलाएँ", tryIt: "खुद आज़माइए", openTag: "यह टैग खोलें",
    steps: ["दर्ज़ी ऑर्डर बोलता है", "ऐप लिखकर वापस सुनाता है", "कपड़े के लिए टैग बनता है", "कारीगर स्कैन करके बांग्ला में सुनता है"],
    intro: "दर्ज़ी हिन्दी बोलता है। कारीगर बांग्ला बोलता है। और एक नीला सूट। आवाज़ चालू कर लीजिए।",
    said: [VOICES.tailor.text, VOICES.book.text, VOICES.saved.text, "यानी: आस्तीन 2 इंच छोटी करके सिलो।"],
    card: { name: "नेहा: नीला सूट", work: "आस्तीन 2 इंच छोटी करनी है", facts: ["कल, घर पहुँचाना है", "₹500 बाकी"] },
    tag: "टैग 7: नीला सूट", tagNote: "यह असली टैग है, इसे फ़ोन से स्कैन कीजिए। ग्राहक का नाम और दाम इस पर नहीं हैं।",
    end: "कारीगर 10 भाषाओं में से चुन सकता है। न पढ़ना पड़ा, न लिखना, न एक भाषा जानना।",
    note: "यह बनाया हुआ ऑर्डर है। आवाज़ें Sarvam के Bulbul से रिकॉर्ड की गई हैं।",
  },
};
