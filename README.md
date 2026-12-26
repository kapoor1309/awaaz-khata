# Awaaz Khata

An order book for small tailor shops in India that you talk to, and cloth tags that talk back.

Built for the Sarvam Year-End Hackathon.

**Try it: https://awaaz-khata.pages.dev**

**Demo video, every feature one by one (4 minutes): https://awaaz-khata.pages.dev/demo.mp4**

**Watch it in 30 seconds, with sound: https://awaaz-khata.pages.dev/how** (no microphone or Hindi needed)

| The app writes the order down | It makes a tag for the cloth | The worker hears it in Bengali |
|---|---|---|
| <img src="docs/order.png" width="240" alt="An order card for Neha's blue suit, written in English"> | <img src="docs/tag.png" width="240" alt="A QR tag for the blue suit"> | <img src="docs/worker.png" width="240" alt="A blue suit speaking the work in Bengali"> |

## Try it in one minute

1. Open the [app](https://awaaz-khata.pages.dev) and tap the first example, or press **Speak** and say: "Neha ka neela suit hai, aasteen 2 inch chhoti karni hai, kal ghar pahunchana hai, 500 rupaye."
2. Press **Yes, save it**. The tag for the suit appears.
3. Press **Open it**, or scan the tag with a phone, and choose a language such as বাংলা. The work is read aloud.
4. Go back and ask: "Kiske paise baaki hain?" (Who still owes money?)

## What it does

1. The tailor says the order in Hindi or Hinglish: "कल नेहा के घर नीला सूट पहुँचाना है, आस्तीन दो इंच छोटी करनी है, 3 बजे याद दिला देना।"
2. The app writes it down and reads it back. If the work has no size ("थोड़ी ढीली"), it asks how many inches while the customer is still in the shop.
3. It makes a QR tag for the garment. The worker who stitches scans it and hears the work in their own language: Hindi, English, Bengali, Gujarati, Marathi, Punjabi, Odia, Tamil, Telugu, Kannada or Malayalam.
4. The worker answers through the same tag, by pressing "Work finished" or by speaking: "হয়ে গেছে" (it is done) marks the garment ready in the tailor's book, and "there is no blue thread" is read out to the tailor in Hindi.
5. Old orders come in from paper: a photo of a notebook page becomes a list to check, with doubtful parts in yellow, and is saved only when the tailor says so. "Try a sample page" shows it without a notebook.
6. It keeps orders under the day they were taken or the day they are due, with the time, the words that were said and every later change.
7. It reminds the tailor on time, and answers questions such as "किसके पैसे बाकी हैं?"

The talking is in Hindi. The screen can be in English or Hindi.

## Built with Sarvam

- **Saaras** hears the tailor in Hindi, and the worker in eleven languages.
- **Sarvam 105B** turns speech into orders, answers questions, tells "it is finished" from "the thread is finished", puts the worker's words into Hindi, and writes names and garments in other languages.
- **Sarvam Prism** double-checks "it is finished". A garment is marked ready only if Prism and Sarvam 105B agree.
- **Sarvam Translate** turns the work into the worker's language, and **Mayura** steps in when a translation looks wrong.
- **Document AI** reads handwritten notebook pages, skips crossed-out lines, and says which parts it is unsure of.
- **Bulbul** reads everything aloud in eleven languages: ten Indian languages and English.

## Mistakes it guards against

- An amount of money is written only if the tailor said that number. Otherwise it asks again.
- Tailoring words that translators get wrong are swapped first. मोहरी (leg opening) used to become "mustard seeds".
- One customer can have several garments, each with its own price, tag and status. A garment, colour or job that was said but not written makes it look again.
- A delivery time and a reminder are kept apart, and a time nobody said is never written.
- Removed orders are kept in their own list and can be brought back.
- If a number changes in translation, the tag also shows the tailor's own words.
- The last change to a saved order can be undone.

## Run it

You need Node.js 22 or newer and a Sarvam API key. There is nothing else to install.

1. Copy `.env.example` to `.env` and add your key.
2. Run `npm start` and open http://localhost:8790.

To scan tags with a phone on the same Wi-Fi, run `npm start -- --wifi`. Anyone on that Wi-Fi can then use your key through the website, so only do this at home.

Run the tests with `npm test`. With the website running, `node tools/check.js` measures how well Hindi sentences are understood.

## Put it online

It runs on Cloudflare Pages, with `site/` as the output folder and a D1 database called `DB`.

1. Run the line in `setup.sql` once in the database's console.
2. Add `SARVAM_API_KEY` as a secret in the Pages project.

Each visitor and each day has a spending limit, set in `functions/limit.js`. If the database is missing, the website refuses to call Sarvam.

## Privacy

Orders are kept in the tailor's own browser. The voice, and the list of open orders, go to Sarvam each time the tailor speaks.
The photo of a notebook page goes to Sarvam to be read, and our server does not keep it.
A tag holds only the garment, the work, the date and a random code. The customer's name and money are never on it.
When a worker answers, the words and that code are kept on the server so the shop can read them, and are deleted once they are older than 30 days and another worker answers.
To count usage, the website keeps a scrambled daily code for each visitor, never the address itself, and deletes it the next day the website is used.

## Not done yet

- Reminders and workers' answers arrive only while the page is open.
- The tailor cannot yet answer a worker's question through the tag.
- Clearing the browser's data deletes the orders. There is no backup.
