const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/lib/seedAudio.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const lib = {};
vm.runInNewContext(compiled, { exports: lib, module: { exports: lib } });

const form = (patch) => ({ ...lib.emptySeedForm(), ...patch });
const plain = (value) => JSON.parse(JSON.stringify(value));
const model = {
  price_per_second: "0.0025",
  video_to_audio_price_per_second: "0.015",
  dubbing_price_per_second: "0.01",
  separation_price_per_second_per_track: "0.00083333",
};

test("a plain prompt sends only the defaults", () => {
  assert.deepEqual(plain(lib.buildSeedRequest(form({ prompt: " rain " }), "seed-audio-1.5")), {
    model: "seed-audio-1.5", output_format: "MP3", max_duration_seconds: 360, prompt: "rain",
  });
});

test("fields from other operations and formats are not sent", () => {
  const body = plain(lib.buildSeedRequest(form({
    mode: "separation", prompt: "speech", audioUrl: "https://a.test/x.mp3", videoUrl: "https://a.test/v.mp4",
    voices: ["en_female_a"], format: "WAV", bitrate: "128", sampleRate: "48000", marking: "full",
  }), "m"));
  assert.deepEqual(body, {
    model: "m", output_format: "WAV", max_duration_seconds: 360, content_marking: "full",
    audio_url: "https://a.test/x.mp3", prompt: "speech",
  });
});

test("dubbing carries the glossary", () => {
  const body = plain(lib.buildSeedRequest(form({ mode: "dubbing", videoUrl: "https://a.test/v.mp4", language: "fr", glossary: "Spark = Étincelle\n\nLightning" }), "m"));
  assert.deepEqual(body.glossary, [{ source: "Spark", target: "Étincelle" }, { source: "Lightning" }]);
});

test("speed is dropped for video to audio", () => {
  const body = lib.buildSeedRequest(form({ prompt: "a", speed: 20, referenceVideo: "https://a.test/v.mp4" }), "m");
  assert.equal(body.speed, undefined);
});

test("conflicting or incomplete input is explained", () => {
  const bad = [
    form({}),
    form({ prompt: "a", voices: ["v"], referenceAudios: "https://a.test/a.mp3" }),
    form({ prompt: "a", referenceImage: "https://a.test/a.png", referenceVideo: "https://a.test/v.mp4" }),
    form({ prompt: "a", referenceAudios: "http://a.test/a.mp3" }),
    form({ mode: "dubbing", videoUrl: "https://a.test/v.mp4" }),
    form({ mode: "dubbing", videoUrl: "https://a.test/v.mp4", language: "fr", subtitles: true, subtitlesUrl: "https://a.test/s.srt" }),
    form({ mode: "separation", audioUrl: "https://a.test/a.mp3" }),
  ];
  for (const item of bad) assert.notEqual(lib.seedFormError(item), "");
  assert.equal(lib.seedFormError(form({ prompt: "a", voices: ["v"], referenceVideo: "https://a.test/v.mp4" })), "");
});

test("the hold matches the API's per-output caps", () => {
  const hold = (patch) => Number(lib.seedHold(model, form(patch)).toFixed(2));
  assert.equal(hold({}), 0.9);
  assert.equal(hold({ referenceVideo: "https://a.test/v.mp4" }), 5.4);
  assert.equal(hold({ mode: "dubbing" }), 3.6);
  assert.equal(hold({ mode: "separation" }), 1.8);
  assert.equal(hold({ count: 2, maxSeconds: 60 }), 0.3);
  assert.equal(lib.seedHold({}, form({})), null);
});

test("voice ids read as names", () => {
  assert.equal(lib.voiceLabel("en_female_allison_uranus_bigtts"), "Allison · en female");
  assert.equal(lib.voiceLabel("something-else"), "something-else");
});
