// Microphone and speaker.
const RATE = 16_000;
const PAUSE = 1_500; // This much quiet after speech means the person has finished.
const GIVE_UP = 7_000;
const LONGEST = 28_000;

// Opus is about ten times smaller than WAV, so it reaches the server much sooner on a slow
// connection. A browser that cannot record it sends WAV.
const SMALL = "audio/webm;codecs=opus";

let context;
const audio = () => (context ??= new AudioContext());

export async function post(path, body) {
  const isSound = body instanceof Blob;
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": isSound ? body.type : "application/json" },
    body: isSound ? body : JSON.stringify(body),
  });
  if (!response.ok) throw Object.assign(new Error(`${path} ${response.status}`), { status: response.status });
  return response.json();
}

/** Listens until a pause. Returns { sound, stop }: sound is a Blob, or null if nobody spoke. */
export async function listen(onLoudness) {
  await audio().resume();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const small = MediaRecorder.isTypeSupported(SMALL);
  const recorder = new MediaRecorder(stream, small ? { mimeType: SMALL, audioBitsPerSecond: 32_000 } : {});
  const parts = [];
  recorder.ondataavailable = (event) => parts.push(event.data);
  const meter = audio().createAnalyser();
  const source = audio().createMediaStreamSource(stream);
  source.connect(meter);
  const wave = new Float32Array(meter.fftSize);
  const start = performance.now();
  let spokeAt = 0;
  let quietest = 0.006; // Low, so that speech straight after the tap still counts.

  const sound = new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(wave);
      const loudness = Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length);
      onLoudness(Math.min(1, loudness * 8));
      quietest = Math.min(quietest, Math.max(loudness, 0.002));
      const time = performance.now();
      if (loudness > Math.max(0.012, quietest * 3)) spokeAt = time;
      const finished = spokeAt ? time - spokeAt > PAUSE : time - start > GIVE_UP;
      if ((finished || time - start > LONGEST) && recorder.state === "recording") recorder.stop();
    }, 60);
    recorder.onstop = async () => {
      clearInterval(timer);
      source.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      try {
        if (!spokeAt) return resolve(null);
        resolve(small ? new Blob(parts, { type: "audio/webm" }) : await toWav(new Blob(parts, { type: recorder.mimeType })));
      } catch (error) { reject(error); }
    };
  });
  recorder.start();
  return { sound, stop: () => recorder.state === "recording" && recorder.stop() };
}

async function toWav(blob) {
  const decoded = await audio().decodeAudioData(await blob.arrayBuffer());
  const length = Math.min(Math.ceil(decoded.duration * RATE), RATE * 29);
  const offline = new OfflineAudioContext(1, length, RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const write = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  write(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); write(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, "data"); view.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32_767, true));
  return new Blob([view], { type: "audio/wav" });
}

const player = new Audio();
const spoken = new Map();
let turn = 0;

export function hush() {
  turn++;
  player.pause();
}

/** Speaks a text. Resolves when it ends, or at once if something newer is said. */
export async function speak(text, language = "hi-IN", onStart = () => {}) {
  hush();
  const mine = turn;
  const key = language + text;
  if (!spoken.has(key)) {
    const request = post("/api/speak", { text, language });
    spoken.set(key, request);
    request.catch(() => spoken.delete(key));
  }
  const { wav } = await spoken.get(key);
  if (mine !== turn) return;
  player.src = `data:audio/wav;base64,${wav}`;
  await player.play();
  onStart();
  await new Promise((resolve) => { player.onended = player.onpause = resolve; });
}
