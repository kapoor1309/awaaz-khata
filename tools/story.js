// Records the voices for the "See how it works" story:  node tools/story.js
// They are saved as files, so playing the story costs nothing and works for any number of people.
// Uses afconvert, which every Mac has, to make the files small.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { callSarvam } from "../functions/sarvam.js";
import { VOICES } from "../site/story.js";

process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
const folder = fileURLToPath(new URL("../site/story/", import.meta.url));
mkdirSync(folder, { recursive: true });

await Promise.all(Object.entries(VOICES).map(async ([name, { text, language, speaker }]) => {
  const answer = await callSarvam(process.env, "/text-to-speech", {
    text, target_language_code: language, model: "bulbul:v4-flash", speaker,
  });
  const wav = `${folder}${name}.wav`;
  writeFileSync(wav, Buffer.from(answer.audios[0], "base64"));
  execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "48000", wav, `${folder}${name}.m4a`]);
  rmSync(wav);
  console.log(`${name}.m4a`);
}));
