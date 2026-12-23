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

const withStorage = (items) => {
  const scoped = {};
  const sessionStorage = {
    getItem: (key) => (Object.prototype.hasOwnProperty.call(items, key) ? items[key] : null),
  };
  vm.runInNewContext(compiled, { exports: scoped, module: { exports: scoped }, sessionStorage });
  return scoped;
};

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

test("saved jobs and the open Seed tab are scoped to one user and workspace", () => {
  assert.equal(lib.seedJobsKey("u1", "org"), "console-seed-audio:u1:org");
  assert.equal(lib.seedOpenKey("u1", "org"), "console-seed-audio-open:u1:org");
  assert.notEqual(lib.seedJobsKey("u1", "a"), lib.seedJobsKey("u1", "b"));
  assert.notEqual(lib.seedOpenKey("u1", ""), lib.seedJobsKey("u1", ""));
});

test("saved Seed jobs are detected only when a stored entry is a real job", () => {
  const jobs = [{ id: "job_1", mode: "generate", label: "rain", createdAt: 1 }];
  assert.equal(withStorage({ "console-seed-audio:u1:org": JSON.stringify(jobs) }).hasSavedSeedJobs("console-seed-audio:u1:org"), true);
  assert.equal(withStorage({ k: JSON.stringify([{ id: "job_1", mode: "bogus" }]) }).hasSavedSeedJobs("k"), false);
  assert.equal(withStorage({ k: JSON.stringify([{ mode: "generate" }]) }).hasSavedSeedJobs("k"), false);
  assert.equal(withStorage({ k: "not json" }).hasSavedSeedJobs("k"), false);
  assert.equal(withStorage({}).hasSavedSeedJobs("missing"), false);
  assert.equal(lib.hasSavedSeedJobs("missing"), false);
});

test("the job limit drops old done jobs but never a pending job", () => {
  const pending = (n) => ({ id: `pending${n}` });
  const done = (n, status = "completed") => ({ id: `done${n}`, data: { status } });
  const lost = (n) => ({ id: `lost${n}`, lost: "gone" });
  const jobs = [
    pending(1),
    ...Array.from({ length: 15 }, (_, i) => done(i + 1)),
    pending(2),
    lost(1),
    done(16, "failed"),
  ];
  const ids = lib.capSeedJobs(jobs).map((j) => j.id);
  assert.equal(ids.includes("pending1"), true);
  assert.equal(ids.includes("pending2"), true);
  assert.equal(ids.includes("done1"), true);
  assert.equal(ids.includes("done12"), true);
  assert.equal(ids.includes("done13"), false);
  assert.equal(ids.includes("lost1"), false);
  assert.equal(ids.includes("done16"), false);
  assert.deepEqual(ids, ["pending1", "done1", "done2", "done3", "done4", "done5", "done6", "done7", "done8", "done9", "done10", "done11", "done12", "pending2"]);
  const manyPending = Array.from({ length: 20 }, (_, i) => pending(i));
  assert.equal(lib.capSeedJobs(manyPending).length, 20);
  assert.equal(lib.capSeedJobs([...manyPending, ...Array.from({ length: 20 }, (_, i) => done(i))]).length, 32);
});
