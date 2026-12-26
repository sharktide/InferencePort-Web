// Request building for ByteDance Seed Audio (POST /v1/audio/generations, /dubbing and /stem-separation).
// The API validates everything again; these checks only catch what the form can explain better.

export type SeedMode = "generate" | "dubbing" | "separation";

export const SEED_CAPABILITY: Record<SeedMode, string> = {
  generate: "audio_scene",
  dubbing: "audio_dubbing",
  separation: "audio_separation",
};

export const SEED_PATH: Record<SeedMode, string> = {
  generate: "/v1/audio/generations",
  dubbing: "/v1/audio/dubbing",
  separation: "/v1/audio/stem-separation",
};

export const SEED_MAX_SECONDS = 360;
export const SEED_MAX_REFERENCES = 6;
export const SEED_MAX_TRACKS = 6;

export const SAMPLE_RATES: Record<string, number[]> = {
  MP3: [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000],
  OGG: [8000, 12000, 16000, 24000, 48000],
};

export const SEED_JOB_LIMIT = 12;

/** Session storage key for saved Seed Audio jobs, scoped to one user and workspace. */
export function seedJobsKey(userId: string, orgSlug: string): string {
  return `console-seed-audio:${userId}:${orgSlug}`;
}

/** Session storage key that remembers the open Seed Audio tab for one user and workspace. */
export function seedOpenKey(userId: string, orgSlug: string): string {
  return `console-seed-audio-open:${userId}:${orgSlug}`;
}

/** True when this browser tab has at least one saved Seed Audio job for the key. */
export function hasSavedSeedJobs(key: string): boolean {
  try {
    const list = JSON.parse(globalThis.sessionStorage?.getItem(key) || "[]");
    return Array.isArray(list)
      && list.some((j: any) => typeof j?.id === "string" && typeof j?.mode === "string" && j.mode in SEED_CAPABILITY);
  } catch {
    return false;
  }
}

/** A job is done when it has a final status or its tracking was lost. */
export function seedJobDone(job: { data?: any; lost?: string }): boolean {
  const status = job?.data?.status;
  return status === "completed" || status === "failed" || !!job?.lost;
}

/** Drop the oldest done jobs past the limit, but never drop a job that is still pending. Input is newest first. */
export function capSeedJobs<T extends { data?: any; lost?: string }>(jobs: T[], limit = SEED_JOB_LIMIT): T[] {
  let done = 0;
  return jobs.filter((job) => {
    if (!seedJobDone(job)) return true;
    done += 1;
    return done <= limit;
  });
}

export interface SeedForm {
  mode: SeedMode;
  prompt: string;
  voices: string[];
  referenceAudios: string;
  referenceImage: string;
  referenceVideo: string;
  volume: number;
  speed: number;
  pitch: number;
  subtitles: boolean;
  videoUrl: string;
  language: string;
  enhancement: string;
  glossary: string;
  subtitlesUrl: string;
  audioUrl: string;
  format: string;
  sampleRate: string;
  bitrate: string;
  channels: string;
  count: number;
  marking: string;
  maxSeconds: number;
}

export const emptySeedForm = (): SeedForm => ({
  mode: "generate",
  prompt: "",
  voices: [],
  referenceAudios: "",
  referenceImage: "",
  referenceVideo: "",
  volume: 0,
  speed: 0,
  pitch: 0,
  subtitles: false,
  videoUrl: "",
  language: "",
  enhancement: "",
  glossary: "",
  subtitlesUrl: "",
  audioUrl: "",
  format: "MP3",
  sampleRate: "",
  bitrate: "",
  channels: "",
  count: 1,
  marking: "",
  maxSeconds: SEED_MAX_SECONDS,
});

export const lines = (value: string): string[] => value.split("\n").map((line) => line.trim()).filter(Boolean);

/** One term per line: "source" or "source = translation". */
export function parseGlossary(value: string): { source: string; target?: string }[] {
  return lines(value).map((line) => {
    const [source, ...rest] = line.split("=");
    const target = rest.join("=").trim();
    return target ? { source: source.trim(), target } : { source: source.trim() };
  });
}

const isHttps = (value: string) => /^https:\/\/\S+$/i.test(value.trim());

/** Returns a message for the first problem, or "" when the form can be sent. */
export function seedFormError(form: SeedForm): string {
  const url = (value: string, name: string) => (isHttps(value) ? "" : `${name} must be a public HTTPS URL.`);
  if (form.mode === "separation") {
    if (!form.audioUrl.trim()) return "Enter the URL of the recording to separate.";
    if (!form.prompt.trim()) return "Describe the tracks to separate.";
    return url(form.audioUrl, "The recording");
  }
  if (form.mode === "dubbing") {
    if (!form.videoUrl.trim()) return "Enter the URL of the video to dub.";
    if (!form.language) return "Choose a target language.";
    if (form.subtitlesUrl.trim()) {
      if (form.subtitles || lines(form.glossary).length) return "A subtitles file cannot be combined with a glossary or generated subtitles.";
      return url(form.videoUrl, "The video") || url(form.subtitlesUrl, "The subtitles file");
    }
    if (parseGlossary(form.glossary).length > 20) return "The glossary takes at most 20 terms.";
    return url(form.videoUrl, "The video");
  }
  if (!form.prompt.trim()) return "Describe the audio you want to generate.";
  const audios = lines(form.referenceAudios);
  if (audios.length > SEED_MAX_REFERENCES) return `Use at most ${SEED_MAX_REFERENCES} reference recordings.`;
  if (form.referenceImage && (audios.length || form.referenceVideo.trim())) return "A reference image cannot be combined with reference audio or video.";
  if (form.voices.length && (audios.length || form.referenceImage)) return "Preset voices cannot be combined with reference audio or an image.";
  if (audios.some((item) => !isHttps(item))) return "Each reference recording must be a public HTTPS URL.";
  if (form.referenceImage && !form.referenceImage.startsWith("data:")) return url(form.referenceImage, "The reference image");
  return form.referenceVideo.trim() ? url(form.referenceVideo, "The reference video") : "";
}

export function buildSeedRequest(form: SeedForm, model: string): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    output_format: form.format,
    max_duration_seconds: form.maxSeconds,
  };
  if (form.count > 1) body.n = form.count;
  if (form.marking && !(form.format === "OGG" && form.marking === "c2pa")) body.content_marking = form.marking;
  if (form.format === "MP3" || form.format === "OGG") {
    if (form.sampleRate && SAMPLE_RATES[form.format].includes(Number(form.sampleRate))) body.sample_rate = Number(form.sampleRate);
    if (form.bitrate.trim()) body.bitrate = Number(form.bitrate);
    if (form.channels) body.channels = Number(form.channels);
  }

  if (form.mode === "separation") {
    body.audio_url = form.audioUrl.trim();
    body.prompt = form.prompt.trim();
  } else if (form.mode === "dubbing") {
    body.video_url = form.videoUrl.trim();
    body.language = form.language;
    if (form.enhancement) body.dialogue_enhancement = form.enhancement;
    if (form.subtitlesUrl.trim()) body.subtitles_url = form.subtitlesUrl.trim();
    const glossary = parseGlossary(form.glossary);
    if (glossary.length) body.glossary = glossary;
    if (form.subtitles) body.subtitles = true;
  } else {
    body.prompt = form.prompt.trim();
    const audios = lines(form.referenceAudios);
    const video = form.referenceVideo.trim();
    if (form.voices.length) body.voices = form.voices;
    if (audios.length) body.reference_audio_urls = audios;
    if (form.referenceImage) body.reference_image_url = form.referenceImage.trim();
    if (video) body.reference_video_url = video;
    if (form.volume) body.volume = form.volume;
    if (form.speed && !video) body.speed = form.speed;
    if (form.pitch) body.pitch = form.pitch;
    if (form.subtitles) body.subtitles = true;
  }
  return body;
}

/** Catalog field holding the per-second rate for what the form will run. */
export function seedRate(model: any, form: SeedForm): number | null {
  const field = form.mode === "separation" ? "separation_price_per_second_per_track"
    : form.mode === "dubbing" ? "dubbing_price_per_second"
    : form.referenceVideo.trim() ? "video_to_audio_price_per_second"
    : "price_per_second";
  const rate = Number(model?.[field]);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** Credits reserved while the job runs, before account discounts and markups. */
export function seedHold(model: any, form: SeedForm): number | null {
  const rate = seedRate(model, form);
  if (rate === null) return null;
  const tracks = form.mode === "separation" ? SEED_MAX_TRACKS : 1;
  return rate * form.maxSeconds * form.count * tracks;
}

/** "en_female_allison_uranus_bigtts" -> "Allison · en female" */
export function voiceLabel(id: string): string {
  const match = /^([a-z]+)_(female|male)_(.+?)(?:_uranus_bigtts)?$/i.exec(id);
  if (!match) return id;
  const name = match[3].split(/[_-]/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
  return `${name} · ${match[1]} ${match[2]}`;
}
