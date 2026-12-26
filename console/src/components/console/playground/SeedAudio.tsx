"use client";

/* ByteDance Seed Audio: scene generation, video dubbing and stem separation.
   Every request is a billed asynchronous job, so job ids are kept for the tab session and polling
   resumes after a reload instead of losing a result that was already paid for. */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Icon from "../../Icon";
import { useOptionalOrgContext } from "../OrgContext";
import shared from "./Playground.module.css";
import styles from "./AudioStudio.module.css";
import { Advanced, Button, Dropzone, ErrorNote, Field, ModelSelect, Range, Segmented, StatusLine, cx } from "./ui";
import { apiJson, bearer, errorMessage, fileToDataUrl, jsonHeaders, uid } from "./api";
import { slug } from "./models";
import {
  SAMPLE_RATES, SEED_CAPABILITY, SEED_MAX_REFERENCES, SEED_MAX_SECONDS, SEED_PATH,
  buildSeedRequest, capSeedJobs, emptySeedForm, seedFormError, seedHold, seedJobDone, seedJobsKey, voiceLabel,
  type SeedForm, type SeedMode,
} from "../../../lib/seedAudio";

const POLL_MS = 3000;
const MAX_POLL_FAILURES = 5;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const FILE_LABEL: Record<string, string> = {
  subtitles: "Subtitles (SRT)",
  timestamps: "Subtitle timestamps (JSON)",
  sourceSubtitles: "Original speech subtitles (SRT)",
  sourceTimestamps: "Original speech timestamps (JSON)",
};
const TRACK_LABEL: Record<string, string> = { speaker: "Speech", sfx: "Sound effects", bgm: "Background music", composite: "Mixed" };
const MODE_LABEL: Record<SeedMode, string> = { generate: "Generate", dubbing: "Dub video", separation: "Separate" };
const ACTION: Record<SeedMode, string> = { generate: "Generate", dubbing: "Dub video", separation: "Split tracks" };

interface Job {
  id: string;
  mode: SeedMode;
  label: string;
  createdAt: number;
  data?: any;
  /** Set when polling gave up; the job itself may still finish. */
  lost?: string;
}

const finished = (job: Job) => job.data?.status === "completed" || job.data?.status === "failed";

function readJobs(key: string): Job[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(key) || "[]");
    if (!Array.isArray(list)) return [];
    return capSeedJobs(list
      .filter((j) => typeof j?.id === "string" && j.mode in MODE_LABEL)
      .map((j): Job => ({
        id: j.id,
        mode: j.mode,
        label: typeof j.label === "string" ? j.label : j.id,
        createdAt: typeof j.createdAt === "number" ? j.createdAt : 0,
      })));
  } catch {
    return [];
  }
}

interface Props {
  session: any;
  apiBase: string;
  /** Catalog entries with at least one Seed Audio capability. */
  models: any[];
  initialModel?: string;
  /** The studio's task chips, so switching tasks works from here too. */
  chips: ReactNode;
}

export default function SeedAudio({ session, apiBase, models, initialModel, chips }: Props) {
  const orgSlug = useOptionalOrgContext()?.activeSlug || "";
  const storageKey = seedJobsKey(session?.user?.id || "", orgSlug);
  const [form, setForm] = useState<SeedForm>(emptySeedForm);
  const [model, setModel] = useState("");
  const [voices, setVoices] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [optionsError, setOptionsError] = useState("");
  const [voiceQuery, setVoiceQuery] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [store, setStore] = useState<{ key: string; jobs: Job[] }>({ key: "", jobs: [] });
  const [activeId, setActiveId] = useState("");
  const [retry, setRetry] = useState(0);
  const tokenRef = useRef(session);
  tokenRef.current = session;

  const set = <K extends keyof SeedForm>(key: K, value: SeedForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    if (initialModel && models.some((m) => slug(m) === initialModel)) setModel(initialModel);
  }, [initialModel, models]);

  const selected = models.find((m) => slug(m) === model) ?? models[0];
  const selectedSlug = selected ? slug(selected) : "";
  const supports = (mode: SeedMode) => !!selected?.capabilities?.includes(SEED_CAPABILITY[mode]);
  const modes = (Object.keys(MODE_LABEL) as SeedMode[]).filter(supports);

  useEffect(() => {
    if (modes.length && !modes.includes(form.mode)) set("mode", modes[0]);
  }, [modes.join(), form.mode]);

  useEffect(() => {
    if (!selectedSlug) return;
    const ctrl = new AbortController();
    setOptionsError("");
    apiJson({ apiBase }, `/v1/audio/voices?model=${encodeURIComponent(selectedSlug)}`, { signal: ctrl.signal })
      .then(({ data }) => {
        setVoices(Array.isArray(data?.voices) ? data.voices : []);
        setLanguages(Array.isArray(data?.dubbing_languages) ? data.dubbing_languages : []);
      })
      .catch((e: any) => {
        if (!ctrl.signal.aborted) setOptionsError(`Voices and languages did not load: ${e?.message || "request failed"}`);
      });
    return () => ctrl.abort();
  }, [apiBase, selectedSlug, retry]);

  /* Jobs belong to one person in one workspace: reload the list when either changes. */
  useEffect(() => {
    const jobs = session?.user?.id ? readJobs(storageKey) : [];
    setStore({ key: storageKey, jobs });
    setActiveId(jobs[0]?.id || "");
    setError("");
  }, [storageKey]);

  const jobs = store.key === storageKey ? store.jobs : [];

  useEffect(() => {
    if (!store.key || !session?.user?.id) return;
    try {
      sessionStorage.setItem(store.key, JSON.stringify(store.jobs.map(({ id, mode, label, createdAt }) => ({ id, mode, label, createdAt }))));
    } catch { /* storage is optional */ }
  }, [store]);

  const patchJob = (key: string, id: string, patch: Partial<Job>) =>
    setStore((s) => (s.key === key ? { key, jobs: capSeedJobs(s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j))) } : s));

  /* One polling loop for every unfinished job. */
  const pendingIds = jobs.filter((j) => !seedJobDone(j)).map((j) => j.id).join();
  useEffect(() => {
    if (!pendingIds) return;
    const key = storageKey;
    const ctrl = new AbortController();
    const failures: Record<string, number> = {};
    let timer = 0;
    const tick = async () => {
      await Promise.all(pendingIds.split(",").map(async (id) => {
        try {
          const r = await fetch(`${apiBase}/v1/audio/jobs/${encodeURIComponent(id)}`, {
            headers: bearer(tokenRef.current), signal: ctrl.signal, cache: "no-store",
          });
          const data = await r.json().catch(() => null);
          if (r.status === 404) {
            patchJob(key, id, { lost: "This job is no longer available. Results expire about an hour after they finish." });
            return;
          }
          if (!r.ok || !data?.status) throw new Error(errorMessage(data, `HTTP ${r.status}`));
          failures[id] = 0;
          patchJob(key, id, { data });
        } catch (e: any) {
          if (ctrl.signal.aborted) return;
          failures[id] = (failures[id] || 0) + 1;
          if (failures[id] >= MAX_POLL_FAILURES) patchJob(key, id, { lost: `Could not check this job: ${e?.message || "request failed"}` });
        }
      }));
      if (!ctrl.signal.aborted) timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => { ctrl.abort(); window.clearTimeout(timer); };
  }, [pendingIds, storageKey, apiBase]);

  const pickImage = async (file: File | null) => {
    setError("");
    if (!file) {
      setImage(null);
      set("referenceImage", "");
      return;
    }
    if (!file.type.startsWith("image/")) return setError("Choose an image file.");
    if (file.size > MAX_IMAGE_BYTES) return setError("The reference image must be at most 10 MB.");
    try {
      set("referenceImage", await fileToDataUrl(file));
      setImage(file);
    } catch (e: any) {
      setError(e?.message || "Could not read the image.");
    }
  };

  const toggleVoice = (id: string) =>
    set("voices", form.voices.includes(id) ? form.voices.filter((v) => v !== id)
      : form.voices.length < SEED_MAX_REFERENCES ? [...form.voices, id] : form.voices);

  const run = async () => {
    if (!session) return setError("Sign in to run audio requests.");
    const problem = seedFormError(form);
    if (problem) return setError(problem);
    const key = storageKey;
    setSubmitting(true);
    setError("");
    try {
      const { data } = await apiJson({ apiBase }, SEED_PATH[form.mode], {
        method: "POST",
        headers: jsonHeaders(session),
        body: JSON.stringify(buildSeedRequest(form, selectedSlug)),
      });
      if (!data?.id) throw new Error("The server did not return a job id.");
      const text = form.mode === "dubbing" ? `Dub to ${form.language}` : form.prompt.trim();
      const job: Job = { id: data.id, mode: form.mode, label: text.slice(0, 48) || uid(), createdAt: Date.now(), data };
      setStore((s) => (s.key === key ? { key, jobs: capSeedJobs([job, ...s.jobs]) } : s));
      setActiveId(job.id);
    } catch (e: any) {
      setError(String(e?.message || "Request failed").slice(0, 500));
    } finally {
      setSubmitting(false);
    }
  };

  const shownVoices = useMemo(() => {
    const q = voiceQuery.trim().toLowerCase();
    return q ? voices.filter((v) => `${v} ${voiceLabel(v)}`.toLowerCase().includes(q)) : voices;
  }, [voices, voiceQuery]);

  const hasAudios = !!form.referenceAudios.trim();
  const hasVideo = !!form.referenceVideo.trim();
  const lossy = form.format === "MP3" || form.format === "OGG";
  const hold = seedHold(selected, form);
  const current = jobs.find((j) => j.id === activeId) ?? null;

  const urlField = (key: "referenceVideo" | "videoUrl" | "audioUrl" | "subtitlesUrl", label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <input className={shared.input} type="url" aria-label={label} placeholder="https://" value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </Field>
  );
  const select = (label: string, value: string, onChange: (v: string) => void, options: [string, string][]) => (
    <Field label={label}>
      <select className={shared.select} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </Field>
  );
  const promptField = (placeholder: string) => (
    <textarea className={shared.textarea} rows={4} maxLength={10000} aria-label="Prompt" placeholder={placeholder} value={form.prompt} onChange={(e) => set("prompt", e.target.value)} />
  );
  const subtitlesToggle = (
    <label className={styles.toggle}>
      <input type="checkbox" checked={form.subtitles} onChange={(e) => set("subtitles", e.target.checked)} />
      Return subtitles
    </label>
  );

  return (
    <div className={shared.studio}>
      <aside className={shared.controls} aria-label="Seed Audio controls">
        <div className={styles.rail}>
          {chips}
          {models.length > 1 && <ModelSelect models={models} value={selectedSlug} onChange={setModel} />}
          {!selected && <p className={styles.note}>Seed Audio is not available in this catalog.</p>}
          {modes.length > 1 && (
            <Segmented label="Seed Audio operation" value={form.mode} onChange={(v) => { setError(""); set("mode", v); }} options={modes.map((m) => ({ value: m, label: MODE_LABEL[m] }))} />
          )}
          {optionsError && (
            <>
              <ErrorNote>{optionsError}</ErrorNote>
              <Button variant="ghost" onClick={() => setRetry((n) => n + 1)}>Retry</Button>
            </>
          )}

          {form.mode === "generate" && (
            <>
              {promptField("Describe the scene: speech, sound effects and music")}
              <Advanced label={form.voices.length ? `Preset voices (${form.voices.length})` : "Preset voices"}>
                <div className={styles.rail}>
                  {(hasAudios || form.referenceImage) && <p className={styles.note}>Remove the reference audio or image to use preset voices.</p>}
                  <input className={shared.input} type="search" aria-label="Search voices" placeholder={`Search ${voices.length} voices`} value={voiceQuery} onChange={(e) => setVoiceQuery(e.target.value)} />
                  <div className={cx(styles.chips, styles.voiceList)}>
                    {shownVoices.map((v) => {
                      const on = form.voices.includes(v);
                      return (
                        <button key={v} type="button" title={v} aria-pressed={on} className={cx(styles.chipBtn, on && styles.chipOn)}
                          disabled={!on && (hasAudios || !!form.referenceImage || form.voices.length >= SEED_MAX_REFERENCES)}
                          onClick={() => toggleVoice(v)}>
                          {voiceLabel(v)}
                        </button>
                      );
                    })}
                  </div>
                  {form.voices.length > 0 && <Button variant="ghost" onClick={() => set("voices", [])}>Clear voices</Button>}
                </div>
              </Advanced>
              <Advanced label="References">
                <div className={styles.rail}>
                  <Field label="Reference audio" hint="Up to 6 URLs, one per line. Used to clone voices or sounds.">
                    <textarea className={shared.textarea} rows={2} aria-label="Reference audio URLs" placeholder="https://" value={form.referenceAudios}
                      disabled={!!form.referenceImage || form.voices.length > 0} onChange={(e) => set("referenceAudios", e.target.value)} />
                  </Field>
                  {!hasAudios && !hasVideo && form.voices.length === 0 ? (
                    <Field label="Reference image">
                      {!image && (
                        <input className={shared.input} type="url" aria-label="Reference image URL" placeholder="https://" value={form.referenceImage} onChange={(e) => set("referenceImage", e.target.value)} />
                      )}
                      <Dropzone accept="image/*" kind="image" file={image} previewUrl={form.referenceImage} onFile={pickImage} hint="Or drop an image (up to 10 MB)" />
                    </Field>
                  ) : (
                    <p className={styles.note}>A reference image cannot be combined with voices, audio or video.</p>
                  )}
                  {!form.referenceImage && urlField("referenceVideo", "Reference video", "Adds a soundtrack to the video (billed at the video rate).")}
                </div>
              </Advanced>
            </>
          )}

          {form.mode === "dubbing" && (
            <>
              {urlField("videoUrl", "Video", "Chinese or English speech.")}
              {select("Target language", form.language, (v) => set("language", v), [["", "Choose a language"], ...languages.map((l): [string, string] => [l, languageName(l)])])}
              <Advanced label="Dubbing options">
                <div className={styles.rail}>
                  {select("Dialogue enhancement", form.enhancement, (v) => set("enhancement", v), [["", "Default"], ["off", "Off"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]])}
                  <Field label="Glossary" hint="One term per line, as source = translation. Up to 20.">
                    <textarea className={shared.textarea} rows={3} aria-label="Glossary" value={form.glossary} onChange={(e) => set("glossary", e.target.value)} />
                  </Field>
                  {subtitlesToggle}
                  {urlField("subtitlesUrl", "Your subtitles file", "Replaces the glossary and generated subtitles.")}
                </div>
              </Advanced>
            </>
          )}

          {form.mode === "separation" && (
            <>
              {urlField("audioUrl", "Recording")}
              {promptField("Which tracks do you want? For example: speech, sound effects and music")}
            </>
          )}

          <Advanced label="Output">
            <div className={styles.rail}>
              {select("Format", form.format, (v) => setForm((f) => ({ ...f, format: v, sampleRate: "" })), ["MP3", "WAV", "FLAC", "OGG"].map((v): [string, string] => [v, v]))}
              {lossy && (
                <>
                  {select("Sample rate", form.sampleRate, (v) => set("sampleRate", v), [["", "Default"], ...SAMPLE_RATES[form.format].map((r): [string, string] => [String(r), `${r} Hz`])])}
                  <Field label="Bitrate (kbps)">
                    <input className={shared.input} type="number" min={8} max={320} aria-label="Bitrate (kbps)" placeholder="Default" value={form.bitrate} onChange={(e) => set("bitrate", e.target.value)} />
                  </Field>
                  {select("Channels", form.channels, (v) => set("channels", v), [["", "Default"], ["1", "Mono"], ["2", "Stereo"]])}
                </>
              )}
              {select("Content marking", form.marking, (v) => set("marking", v), ([["", "Default"], ["none", "None"], ["c2pa", "C2PA"], ["watermark", "Watermark"], ["full", "Full"]] as [string, string][]).filter(([v]) => !(form.format === "OGG" && v === "c2pa")))}
              {form.mode === "generate" && (
                <>
                  <Range label="Volume" value={form.volume} min={-50} max={100} onChange={(v) => set("volume", v)} />
                  {!hasVideo && <Range label="Speed" value={form.speed} min={-50} max={100} onChange={(v) => set("speed", v)} />}
                  <Range label="Pitch" value={form.pitch} min={-12} max={12} onChange={(v) => set("pitch", v)} />
                  {subtitlesToggle}
                </>
              )}
              <Range label="Results" value={form.count} min={1} max={4} onChange={(v) => set("count", v)} />
              <Range label="Longest output to cover" value={form.maxSeconds} min={1} max={SEED_MAX_SECONDS} onChange={(v) => set("maxSeconds", v)} format={(v) => `${v}s`} />
            </div>
          </Advanced>

          {hold !== null && (
            <p className={styles.note}>
              Reserves up to ${hold.toFixed(2)} of credits while the job runs, before discounts. You pay only for the audio produced.
            </p>
          )}
          <Button icon="play" busy={submitting} disabled={!selected} onClick={run} className={styles.runBtn}>{ACTION[form.mode]}</Button>
        </div>
      </aside>

      <section className={shared.stage} aria-label="Seed Audio output">
        {error && <ErrorNote onDismiss={() => setError("")}>{error}</ErrorNote>}
        {current ? <JobView key={current.id} job={current} onRetry={() => patchJob(storageKey, current.id, { lost: undefined })} /> : (
          <div className={styles.empty}>
            <Icon name="music" size={28} />
            <p>Run a job to see its output here.</p>
          </div>
        )}
        {jobs.length > 0 && (
          <Advanced label="Jobs" defaultOpen={jobs.length > 1}>
            <ul className={styles.history}>
              {jobs.map((j) => (
                <li key={j.id}>
                  <button type="button" aria-pressed={j.id === activeId} className={cx(styles.histItem, j.id === activeId && styles.histOn)} onClick={() => setActiveId(j.id)}>
                    <span className={styles.histLabel}>{j.label}</span>
                    <span className={styles.histMeta}>{MODE_LABEL[j.mode]} &middot; {j.data?.status ?? (j.lost ? "unavailable" : "checking")}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Advanced>
        )}
      </section>
    </div>
  );
}

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code;
  } catch {
    return code;
  }
}

/** Only http(s) links from the response are ever rendered. */
const safeUrl = (value: unknown): string => (typeof value === "string" && /^https:\/\//i.test(value) ? value : "");

function Media({ url, title, video }: { url: string; title: string; video?: boolean }) {
  if (!url) return null;
  return (
    <div className={styles.inputPreview}>
      <span className={styles.inputCap}>
        {title} &middot; <a href={url} target="_blank" rel="noreferrer">Open</a>
      </span>
      {video ? <video controls preload="metadata" src={url} className={styles.outVideo} /> : <audio controls preload="metadata" src={url} className={styles.inAudio} />}
    </div>
  );
}

function JobView({ job, onRetry }: { job: Job; onRetry: () => void }) {
  const data = job.data;
  const usage = data?.usage;
  const results: any[] = Array.isArray(data?.results) ? data.results : [];

  if (job.lost) {
    return (
      <div className={styles.outBody}>
        <ErrorNote>{job.lost}</ErrorNote>
        <div><Button variant="ghost" onClick={onRetry}>Check again</Button></div>
      </div>
    );
  }
  if (!finished(job)) {
    return (
      <div className={cx(shared.fadeIn, styles.busy)}>
        <StatusLine state="pending">Working&hellip; you can switch tabs; the job keeps running.</StatusLine>
        <div className={cx(shared.skeleton, styles.busyBar)} />
      </div>
    );
  }
  return (
    <div className={cx(shared.fadeIn, styles.outBody)}>
      <div className={styles.outHead}>
        <span className={styles.outName}>{job.label}</span>
        <span className={styles.outMeta}>
          {MODE_LABEL[job.mode]}
          {typeof usage?.payg_credits_charged === "number" && <> &middot; {usage.payg_credits_charged} credits</>}
          {typeof usage?.billed_seconds === "number" && <> &middot; {usage.billed_seconds}s billed</>}
        </span>
      </div>
      {data.status === "failed" && <ErrorNote>{errorMessage(data.error, "The job failed.")}</ErrorNote>}
      {results.map((result, i) => {
        const files: any[] = Array.isArray(result?.files) ? result.files : [];
        const tracks: any[] = Array.isArray(result?.tracks) ? result.tracks : [];
        const number = results.length > 1 ? ` ${i + 1}` : "";
        return (
          <div key={i} className={styles.rail}>
            <Media url={safeUrl(result?.audio_url)} title={`Audio${number}`} />
            {tracks.map((t, n) => <Media key={n} url={safeUrl(t?.url)} title={`Track: ${TRACK_LABEL[t?.type] || t?.type || n + 1}`} />)}
            {files.map((f, n) => {
              const url = safeUrl(f?.url);
              const role = String(f?.role || "file");
              if (role === "video") return <Media key={n} url={url} title={`Video${number}`} video />;
              return url ? <a key={n} href={url} target="_blank" rel="noreferrer">{FILE_LABEL[role] || role}</a> : null;
            })}
            {result?.storage?.status === "failed" && <p className={styles.notice}>This result could not be copied to your storage bucket.</p>}
          </div>
        );
      })}
      {results.length > 0 && <p className={styles.note}>Links are temporary. Download what you want to keep.</p>}
      <Advanced label="Response JSON">
        <pre className={styles.pre}>{JSON.stringify(data, null, 2)}</pre>
      </Advanced>
    </div>
  );
}
