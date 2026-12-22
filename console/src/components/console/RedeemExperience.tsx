"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import Icon from "../Icon";
import {
  BASE58_ALPHABET,
  RedeemError,
  codeDensity,
  consolePath,
  decodeRedeemCode,
  expiryStatus,
  extractRedeemCode,
  formatBudget,
  formatCodeChunks,
  formatCountdown,
  formatExpiryDate,
  redeemHref,
  validateRedeemCode,
  type RedeemCode,
} from "../../lib/redeem";
import { createConfetti, createFanfare, type ConfettiApi, type FanfareApi } from "./redeemEffects";
import s from "./RedeemExperience.module.css";

type Phase = "boot" | "ready" | "redeeming" | "redeemed" | "missing" | "invalid";
type Theme = "light" | "dark";
type CopyKind = "key" | "curl";

const CURL_SNIPPET = 'curl https://api.inferenceport.ai/v1/me \\\n  -H "Authorization: Bearer $IP_API_KEY"';

const CODE_FACTS: Array<{ icon: "key" | "coins" | "clock-countdown"; label: string; copy: string }> = [
  { icon: "key", label: "Key name", copy: "The label given to the API key." },
  { icon: "coins", label: "Monthly budget", copy: "The credit limit for each UTC month." },
  { icon: "clock-countdown", label: "Expiry", copy: "The date and time the key stops working." },
];

const DOCS_HREF = "https://docs.inferenceport.ai/";

function cssVars(vars: Record<string, string | number>): CSSProperties {
  return vars as CSSProperties;
}

function BoltMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="170 30 320 565" fill="currentColor" aria-hidden="true">
      <path d="M320 45h145L352 233h121L183 580l105-252H183z" />
    </svg>
  );
}

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5H4Z" fill="currentColor" stroke="none" />
      {on ? (
        <>
          <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
          <path d="M18.2 6.5a7.8 7.8 0 0 1 0 11" />
        </>
      ) : (
        <>
          <path d="M16 9.5l5 5" />
          <path d="M21 9.5l-5 5" />
        </>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Top bar                                                             */
/* ------------------------------------------------------------------ */

function Topbar({
  host,
  theme,
  soundOn,
  onThemeToggle,
  onSoundToggle,
}: {
  host: string;
  theme: Theme;
  soundOn: boolean;
  onThemeToggle: () => void;
  onSoundToggle: () => void;
}) {
  const consoleHref = consolePath(host);
  return (
    <header className={s.topbar}>
      <div className={s.topbarInner}>
        <div className={s.brandGroup}>
          <a className={s.brand} href={consoleHref} aria-label="InferencePort AI Developer Console">
            <BoltMark className={s.brandBolt} />
            <span className={s.brandName}>InferencePort AI</span>
            <span className={s.brandSub}>Developer Console</span>
          </a>
          <span className={s.brandTag}>Redeem</span>
        </div>
        <div className={s.topActions}>
          <nav className={s.topLinks} aria-label="Console links">
            <a className={s.topLink} href={consoleHref}>Console</a>
            <a className={s.topLink} href={DOCS_HREF} target="_blank" rel="noreferrer">Docs</a>
          </nav>
          <button
            type="button"
            className={s.iconBtn}
            onClick={onSoundToggle}
            aria-pressed={soundOn}
            aria-label={soundOn ? "Mute sound effects" : "Unmute sound effects"}
            title={soundOn ? "Sound on" : "Sound off"}
          >
            <SpeakerIcon on={soundOn} />
          </button>
          <button
            type="button"
            className={s.iconBtn}
            onClick={onThemeToggle}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}

function Footer({ host }: { host: string }) {
  return (
    <footer className={s.footer}>
      <div className={s.footerInner}>
        <span className={s.footerBrand}>
          <BoltMark className={s.footerBolt} /> InferencePort AI
        </span>
        <p className={s.footerNote}>Decoded in your browser. No backend request is made.</p>
        <nav className={s.footerLinks} aria-label="Footer">
          <a href={consolePath(host)}>Console</a>
          <a href={DOCS_HREF} target="_blank" rel="noreferrer">API docs</a>
          <a href="https://inferenceport.ai/security.html" target="_blank" rel="noreferrer">Security</a>
        </nav>
      </div>
    </footer>
  );
}

function BootScreen() {
  return (
    <main className={s.boot} role="status" aria-live="polite">
      <span className={s.bootRing} aria-hidden="true">
        <BoltMark className={s.bootBolt} />
      </span>
      <p className={s.bootText}>Loading redeem code…</p>
    </main>
  );
}

function CodeFacts({ stacked = false }: { stacked?: boolean }) {
  return (
    <section className={`${s.facts} ${stacked ? s.factsStack : ""}`} aria-label="What the code contains">
      {CODE_FACTS.map((item) => (
        <div key={item.label} className={s.fact}>
          <span className={s.factIcon} aria-hidden="true"><Icon name={item.icon} size={19} /></span>
          <div>
            <h2 className={s.factTitle}>{item.label}</h2>
            <p className={s.factCopy}>{item.copy}</p>
          </div>
        </div>
      ))}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ready: the redeem code                                              */
/* ------------------------------------------------------------------ */

function ReadyScreen({
  code,
  host,
  onRedeem,
}: {
  code: string;
  host: string;
  onRedeem: () => void;
}) {
  const { density, chunks } = useMemo(() => {
    const info = codeDensity(code.length);
    return { density: info.density, chunks: formatCodeChunks(code, info.chunkSize) };
  }, [code]);

  return (
    <main className={s.main}>
      <section className={s.intro} aria-labelledby="redeem-title">
        <h1 className={s.heroTitle} id="redeem-title">Redeem your API key.</h1>
        <p className={s.heroLead}>
          This link holds an API key, its monthly budget, its expiry and its name. Redeem the code to decode and show
          them. Everything runs in your browser.
        </p>
      </section>

      <section className={s.codeCard} aria-labelledby="code-label">
        <header className={s.codeHead}>
          <h2 className={s.codeLabel} id="code-label">Redeem code</h2>
          <span className={s.codeMeta}>Base58 · {code.length} characters</span>
        </header>
        <div className={s.codeBody}>
          <div
            className={s.code}
            data-density={density}
            role="img"
            aria-label={`Redeem code, ${code.length} Base58 characters`}
          >
            <span className={s.srOnly}>{code}</span>
            {chunks.map((chunk, index) => (
              <span
                key={`${chunk}-${index}`}
                aria-hidden="true"
                className={s.codeChunk}
                style={cssVars({ "--i": index })}
              >
                {chunk}
              </span>
            ))}
          </div>
        </div>
        <footer className={s.codeFoot}>
          <p className={s.codeNote}>
            <Icon name="lock-simple" size={14} /> Decoded in your browser. Nothing is sent to a server.
          </p>
          <button type="button" className={s.primaryBtn} onClick={onRedeem}>
            <Icon name="gift" size={18} />
            Redeem key
            <span className={s.btnArrow} aria-hidden="true">→</span>
          </button>
        </footer>
      </section>

      <CodeFacts />

      <Footer host={host} />
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Missing / invalid code                                              */
/* ------------------------------------------------------------------ */

function CodeEntry({
  initialCode,
  message,
  onSubmitCode,
}: {
  initialCode: string;
  message: string;
  onSubmitCode: (code: string) => void;
}) {
  const [value, setValue] = useState(initialCode);
  const [localError, setLocalError] = useState("");
  const shownError = localError || message;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = value.trim();
    const problem = validateRedeemCode(clean);
    if (problem) {
      setLocalError(problem);
      return;
    }
    setLocalError("");
    onSubmitCode(clean);
  };

  return (
    <form className={s.entryForm} onSubmit={submit} noValidate>
      <label className={s.entryLabel} htmlFor="redeem-code-input">Redeem code</label>
      <div className={s.entryRow}>
        <input
          id="redeem-code-input"
          className={s.entryInput}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (localError) setLocalError("");
          }}
          placeholder="Paste your Base58 code"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={shownError ? "redeem-code-error" : undefined}
        />
        <button type="submit" className={s.entryBtn}>
          Open code <span aria-hidden="true">→</span>
        </button>
      </div>
      {shownError && (
        <p className={s.formError} id="redeem-code-error" role="alert">
          {shownError}
        </p>
      )}
    </form>
  );
}

function EntryScreen({
  invalid,
  message,
  initialCode,
  host,
  onSubmitCode,
}: {
  invalid: boolean;
  message: string;
  initialCode: string;
  host: string;
  onSubmitCode: (code: string) => void;
}) {
  return (
    <main className={s.main}>
      <section className={s.entry} aria-labelledby="entry-title">
        <h1 className={s.heroTitle} id="entry-title">
          {invalid ? "That code could not be read." : "Enter a redeem code."}
        </h1>
        <p className={s.heroLead}>
          {invalid
            ? "Check that you copied the whole link or code, then try again. You can also paste the Base58 code below."
            : "Open the full redeem link you were given, or paste the Base58 code below."}
        </p>
        <CodeEntry initialCode={initialCode} message={message} onSubmitCode={onSubmitCode} />
        <CodeFacts stacked />
      </section>

      <Footer host={host} />
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Redeeming: decode progress                                          */
/* ------------------------------------------------------------------ */

function DecodeOverlay({
  result,
  durationMs,
  onDone,
}: {
  result: RedeemCode;
  durationMs: number;
  onDone: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const scrambleRef = useRef<HTMLPreElement>(null);
  const percentRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let frameId = 0;
    let startedAt: number | null = null;
    let lastPercent = -1;
    let lastStatus = "";
    const raw = result.apiKey;
    const total = Math.max(1, durationMs);

    panelRef.current?.focus({ preventScroll: true });

    const frame = (now: number) => {
      if (startedAt === null) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / total);
      const percent = Math.round(progress * 100);
      if (percent !== lastPercent) {
        lastPercent = percent;
        if (percentRef.current) percentRef.current.textContent = String(percent).padStart(3, "0") + "%";
      }
      if (barRef.current) barRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;

      const status = progress < 0.3
        ? "Reading the code"
        : progress < 0.72
          ? `Decoding ${result.decodedBytes} bytes`
          : "Reading key details";
      if (status !== lastStatus) {
        lastStatus = status;
        if (statusRef.current) statusRef.current.textContent = status;
      }

      if (scrambleRef.current) {
        if (progress >= 0.97) {
          scrambleRef.current.textContent = raw;
        } else {
          const revealRatio = Math.max(0, Math.min(1, (progress - 0.12) / 0.76));
          const revealCount = Math.floor(raw.length * revealRatio);
          let scrambled = raw.slice(0, revealCount);
          for (let i = revealCount; i < raw.length; i += 1) {
            scrambled += BASE58_ALPHABET[Math.floor(Math.random() * BASE58_ALPHABET.length)];
          }
          scrambleRef.current.textContent = scrambled;
        }
      }

      if (progress < 1) frameId = window.requestAnimationFrame(frame);
      else onDone();
    };

    frameId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(frameId);
  }, [durationMs, onDone, result]);

  return (
    <div className={s.overlay} role="dialog" aria-modal="true" aria-labelledby="decode-title">
      <div className={s.overlayCard} ref={panelRef} tabIndex={-1}>
        <div className={s.overlayHead}>
          <span className={s.spinner} aria-hidden="true">
            <BoltMark className={s.spinnerBolt} />
          </span>
          <div className={s.overlayCopy}>
            <p className={s.overlayTitle} id="decode-title">Decoding your key</p>
            <p className={s.overlayStatus} ref={statusRef} role="status" aria-live="polite">Reading the code</p>
          </div>
          <span className={s.overlayPercent} ref={percentRef} aria-hidden="true">000%</span>
        </div>
        <div className={s.progressTrack} aria-hidden="true">
          <span ref={barRef} className={s.progressBar} />
        </div>
        <pre ref={scrambleRef} className={s.scramble} aria-hidden="true">{result.code}</pre>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Redeemed                                                            */
/* ------------------------------------------------------------------ */

function BudgetCard({ budget, trigger }: { budget: number | null; trigger: number }) {
  const [shown, setShown] = useState<number | null>(budget === null ? null : 0);

  useEffect(() => {
    if (budget === null) {
      setShown(null);
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || trigger <= 0) {
      setShown(budget);
      return;
    }
    let frameId = 0;
    const duration = 1500;
    const startedAt = performance.now();
    setShown(0);
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      setShown(budget * eased);
      if (progress < 1) frameId = window.requestAnimationFrame(tick);
      else setShown(budget);
    };
    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [budget, trigger]);

  const finalText = budget === null ? "∞" : formatBudget(budget);
  const value = budget === null || shown === null
    ? null
    : Number.isInteger(budget)
      ? Math.round(shown)
      : shown;
  const text = value === null ? "∞" : formatBudget(value);
  const note = budget === null
    ? "No monthly budget was set in this redeem code."
    : budget === 0
      ? "This key starts with a zero-credit monthly budget."
      : "Resets at the start of each UTC month.";

  return (
    <section className={s.budgetCard} aria-labelledby="budget-label">
      <div className={s.budgetHead}>
        <h2 className={s.budgetLabel} id="budget-label">Monthly budget</h2>
        <span className={s.budgetMeta}>{budget === null ? "Not set in this code" : "From the redeem code"}</span>
      </div>
      <div className={s.budgetValueWrap} key={trigger}>
        <span
          className={s.budgetNumber}
          style={cssVars({ "--budget-chars": Math.max(1, finalText.length) })}
          aria-hidden="true"
        >
          {text}
        </span>
        <span className={s.budgetUnit} aria-hidden="true">
          {budget === null ? "no limit" : "credits / month"}
        </span>
        <span className={s.srOnly}>
          {budget === null ? "No monthly budget limit was set in this code." : `${finalText} credits per month.`}
        </span>
      </div>
      <p className={s.budgetNote}>{note}</p>
    </section>
  );
}

function RedeemedScreen({
  result,
  host,
  trigger,
  now,
  headingRef,
  copied,
  copyError,
  onCopyKey,
  onCopyCurl,
  onReplay,
}: {
  result: RedeemCode;
  host: string;
  trigger: number;
  now: number;
  headingRef: RefObject<HTMLHeadingElement>;
  copied: CopyKind | null;
  copyError: string;
  onCopyKey: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onCopyCurl: () => void;
  onReplay: () => void;
}) {
  const expiry = expiryStatus(result.expiresAt, now);
  const dateText = result.expiresAt ? formatExpiryDate(result.expiresAt, result.expiryDateOnly) : "Never";
  const statusLabel = expiry.state === "none"
    ? "No expiry"
    : expiry.state === "active"
      ? "Active"
      : expiry.state === "soon"
        ? "Expires soon"
        : "Expired";
  const statusClass = expiry.state === "active"
    ? s.statusActive
    : expiry.state === "soon"
      ? s.statusSoon
      : expiry.state === "expired"
        ? s.statusExpired
        : s.statusNone;

  let expiryNote: string;
  if (!result.expiresAt || expiry.remainingMs === null) {
    expiryNote = "No expiry was set in this redeem code.";
  } else if (expiry.state === "expired") {
    const elapsed = Math.abs(expiry.remainingMs);
    expiryNote = elapsed < 1000
      ? "Expired just now (UTC)."
      : `Expired ${formatCountdown(elapsed)} ago (UTC).`;
  } else {
    expiryNote = `Expires in ${formatCountdown(expiry.remainingMs)} (UTC).`;
  }

  const name = result.name;
  const apiKeysHref = consolePath(host, "api-key/");
  const redeemBase = redeemHref(host);

  return (
    <main className={s.main}>
      <section className={s.reveal} aria-labelledby="reveal-title">
        <p className={s.successLine}>
          <Icon name="check-circle" size={18} /> Key redeemed
        </p>
        <h1 ref={headingRef} tabIndex={-1} className={s.revealName} id="reveal-title">
          {name ?? "Your new API key"}
        </h1>
        <p className={s.revealLead}>
          Everything from the redeem code is decoded. Copy the key and check the budget and expiry below.
        </p>
      </section>

      <BudgetCard budget={result.budget} trigger={trigger} />

      <section className={s.details} aria-label="Key details">
        <article className={s.detailCard}>
          <div className={s.detailHead}>
            <span className={s.detailLabel}>Key name</span>
          </div>
          <p className={s.detailValue}>{name ?? "Untitled key"}</p>
          <p className={s.detailNote}>
            {name ? "From the redeem code." : "No name was set in this redeem code."}
          </p>
        </article>
        <article className={s.detailCard}>
          <div className={s.detailHead}>
            <span className={s.detailLabel}>Expiry</span>
            <span className={`${s.status} ${statusClass}`}>
              <span className={s.statusDot} aria-hidden="true" />
              {statusLabel}
            </span>
          </div>
          <p className={s.detailValue}>{dateText}</p>
          <p className={s.detailNote}>{expiryNote}</p>
        </article>
      </section>

      <section className={s.keyPanel} aria-labelledby="key-title">
        <div className={s.keyHead}>
          <div>
            <h2 className={s.keyTitle} id="key-title">API key</h2>
            <p className={s.keyMeta}>
              Base58 decoded · {result.encodedLength} chars → {result.decodedBytes} bytes
            </p>
          </div>
          <span className={s.secretNote}>
            <Icon name="lock-simple" size={13} /> Keep it secret
          </span>
        </div>

        <div className={s.secretRow}>
          <pre className={s.secret} aria-label="Decoded API key"><code>{result.apiKey}</code></pre>
          <button
            type="button"
            className={`${s.copyBtn} ${copied === "key" ? s.copyBtnDone : ""}`}
            onClick={onCopyKey}
          >
            <Icon name={copied === "key" ? "check" : "copy"} size={17} />
            {copied === "key" ? "Copied" : "Copy key"}
          </button>
        </div>
        {copyError && <p className={s.copyError} role="alert">{copyError}</p>}

        <div className={s.quick}>
          <div className={s.quickHead}>
            <span className={s.quickLabel}>Test with curl</span>
            <button type="button" className={s.textBtn} onClick={onCopyCurl}>
              {copied === "curl" ? "Copied" : "Copy"}
            </button>
          </div>
          <pre className={s.curl}><code>{CURL_SNIPPET}</code></pre>
          <p className={s.quickNote}>
            Replace <code>$IP_API_KEY</code> with the key above, then run the command in your terminal.
          </p>
        </div>
      </section>

      <div className={s.actions}>
        <a className={s.primaryBtn} href={apiKeysHref}>
          Open API keys <span className={s.btnArrow} aria-hidden="true">→</span>
        </a>
        <a className={s.ghostBtn} href={DOCS_HREF} target="_blank" rel="noreferrer">API docs</a>
        <button type="button" className={s.ghostBtn} onClick={onReplay}>
          <Icon name="arrow-clockwise" size={15} /> Replay celebration
        </button>
        <a className={s.ghostBtn} href={redeemBase}>Redeem another code</a>
      </div>

      <Footer host={host} />
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Page state                                                          */
/* ------------------------------------------------------------------ */

export default function RedeemExperience() {
  const [phase, setPhase] = useState<Phase>("boot");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<RedeemCode | null>(null);
  const [result, setResult] = useState<RedeemCode | null>(null);
  const [theme, setTheme] = useState<Theme>("light");
  const [soundOn, setSoundOn] = useState(true);
  const [host, setHost] = useState("");
  const [copied, setCopied] = useState<CopyKind | null>(null);
  const [copyError, setCopyError] = useState("");
  const [trigger, setTrigger] = useState(0);
  const [now, setNow] = useState(0);
  const [overlayMs, setOverlayMs] = useState(1600);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const confettiRef = useRef<ConfettiApi | null>(null);
  const fanfareRef = useRef<FanfareApi | null>(null);
  const soundOnRef = useRef(true);
  const copiedTimer = useRef<number | null>(null);
  const finishRef = useRef<() => void>(() => {});

  const getFanfare = useCallback((): FanfareApi => {
    if (!fanfareRef.current) {
      fanfareRef.current = createFanfare();
      fanfareRef.current.setEnabled(soundOnRef.current);
    }
    return fanfareRef.current;
  }, []);

  /* Boot: read console theme, sound preference and the redeem code from the URL. */
  useEffect(() => {
    setHost(window.location.hostname);

    let storedTheme: string | null = null;
    try {
      storedTheme = window.localStorage.getItem("console-theme");
    } catch {
      storedTheme = null;
    }
    const prefersDark = Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);
    const initialTheme: Theme = storedTheme === "dark" || storedTheme === "light" ? storedTheme : prefersDark ? "dark" : "light";
    setTheme(initialTheme);
    document.documentElement.setAttribute("data-theme", initialTheme);

    let storedSound: string | null = null;
    try {
      storedSound = window.localStorage.getItem("redeem-sound");
    } catch {
      storedSound = null;
    }
    const sound = storedSound !== "off";
    setSoundOn(sound);
    soundOnRef.current = sound;

    const found = extractRedeemCode(new URLSearchParams(window.location.search));
    if (!found) {
      setPhase("missing");
      return;
    }
    setCode(found.code);
    const problem = validateRedeemCode(found.code);
    if (problem) {
      setMessage(problem);
      setPhase("invalid");
      return;
    }
    setPhase("ready");
  }, []);

  /* Canvas confetti engine. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const api = createConfetti(canvas, { reducedMotion: reduced });
    confettiRef.current = api;
    return () => {
      api.destroy();
      if (confettiRef.current === api) confettiRef.current = null;
    };
  }, []);

  useEffect(() => () => {
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    fanfareRef.current?.close();
  }, []);

  /* Expiry countdown ticks once per second after redeem. */
  useEffect(() => {
    if (phase !== "redeemed") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== "redeemed") return;
    headingRef.current?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    if (phase !== "redeemed" || !result) return;
    const previous = document.title;
    document.title = `${result.name ?? "Your API key"} · Redeemed · InferencePort AI`;
    return () => {
      document.title = previous;
    };
  }, [phase, result]);

  /* Confetti runs on the first reveal and on every replay. */
  useEffect(() => {
    if (phase !== "redeemed" || trigger === 0) return;
    confettiRef.current?.celebrate();
  }, [phase, trigger]);

  const handleDecoded = useCallback(() => {
    finishRef.current();
  }, []);

  useEffect(() => {
    finishRef.current = () => {
      if (!pending) return;
      setResult(pending);
      setPending(null);
      setNow(Date.now());
      setTrigger((value) => value + 1);
      setPhase("redeemed");
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      getFanfare().reveal();
    };
  });

  const startRedeem = () => {
    if (phase !== "ready" || !code) return;
    let decoded: RedeemCode;
    try {
      decoded = decodeRedeemCode(code, new URLSearchParams(window.location.search));
    } catch (error) {
      setMessage(error instanceof RedeemError ? error.message : "This redeem code could not be decoded. Check that you copied the whole link.");
      setPhase("invalid");
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      return;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const duration = reduced ? 220 : 1600;
    setOverlayMs(duration);
    setPending(decoded);
    setCopied(null);
    setCopyError("");
    setPhase("redeeming");
    getFanfare().riser(Math.max(0.18, duration / 1000 - 0.2));
  };

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("console-theme", next);
    } catch {
      /* Theme still applies for this page view. */
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    soundOnRef.current = next;
    const fanfare = getFanfare();
    fanfare.setEnabled(next);
    try {
      window.localStorage.setItem("redeem-sound", next ? "on" : "off");
    } catch {
      /* Sound preference still applies for this page view. */
    }
    if (next) fanfare.copy();
  };

  const replayMoment = () => {
    setTrigger((value) => value + 1);
    setNow(Date.now());
    getFanfare().reveal();
  };

  const copyText = async (text: string, kind: CopyKind) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        if (!ok) throw new Error("copy failed");
      }
      setCopyError("");
      setCopied(kind);
      getFanfare().copy();
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(null), 2200);
    } catch {
      setCopyError("Your browser blocked the clipboard. Select the key and copy it manually.");
    }
  };

  const onCopyKey = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (!result) return;
    void copyText(result.apiKey, "key");
    const rect = event.currentTarget.getBoundingClientRect();
    confettiRef.current?.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 26);
  };

  const handleRootPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (phase !== "redeemed") return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, input, textarea, select, summary, label, pre, code")) return;
    confettiRef.current?.burst(event.clientX, event.clientY, 24);
  };

  const openCode = (nextCode: string) => {
    window.location.assign(redeemHref(window.location.hostname, nextCode));
  };

  return (
    <div className={s.experience} data-phase={phase} onPointerDown={handleRootPointerDown}>
      <Topbar
        host={host}
        theme={theme}
        soundOn={soundOn}
        onThemeToggle={toggleTheme}
        onSoundToggle={toggleSound}
      />

      {phase === "boot" && <BootScreen />}

      {phase === "ready" && <ReadyScreen code={code} host={host} onRedeem={startRedeem} />}

      {(phase === "missing" || phase === "invalid") && (
        <EntryScreen
          key={phase}
          invalid={phase === "invalid"}
          message={phase === "invalid" ? message : ""}
          initialCode={phase === "invalid" ? code : ""}
          host={host}
          onSubmitCode={openCode}
        />
      )}

      {phase === "redeemed" && result && (
        <RedeemedScreen
          result={result}
          host={host}
          trigger={trigger}
          now={now || Date.now()}
          headingRef={headingRef}
          copied={copied}
          copyError={copyError}
          onCopyKey={onCopyKey}
          onCopyCurl={() => { void copyText(CURL_SNIPPET, "curl"); }}
          onReplay={replayMoment}
        />
      )}

      {phase === "redeeming" && pending && (
        <DecodeOverlay result={pending} durationMs={overlayMs} onDone={handleDecoded} />
      )}

      <canvas ref={canvasRef} className={s.confettiCanvas} aria-hidden="true" />
    </div>
  );
}
