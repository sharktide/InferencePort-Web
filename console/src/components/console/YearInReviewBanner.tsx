"use client";

import { yearInReviewHref } from "../../lib/consoleTabs";
import styles from "./YearInReviewBanner.module.css";

/* Promo banner on the personal Overview: the only entry point to the standalone 2026 recap (no sidebar tab). */
export default function YearInReviewBanner() {
  const hostname = typeof window === "undefined" ? "" : window.location.hostname;
  const href = hostname ? yearInReviewHref(hostname, window.location.search) : "/console/2026/";
  return (
    <a className={styles.banner} href={href} aria-label="Open your 2026 Year in Review">
      <span className={styles.copy}>
        <span className={styles.eyebrow}>InferencePort · Year in review</span>
        <span className={styles.title}>Your <span className={styles.mark}>2026</span> year in review is ready.</span>
        <span className={styles.text}>Top model, busiest month, longest streak — your year in numbers, read from your full wallet ledger.</span>
        <span className={styles.cta}>Open your 2026 recap <span aria-hidden="true">→</span></span>
      </span>
      <span className={styles.art} aria-hidden="true">
        <span className={styles.artTop}>
          <span className={styles.artBolt}><svg viewBox="170 30 320 565" fill="currentColor"><path d="M320 45h145L352 233h121L183 580l105-252H183z" /></svg></span>
          <span className={styles.artKicker}>Year in review</span>
        </span>
        <span className={styles.artYear}>2026</span>
        <span className={styles.artBars}><i /><i /><i /><i /><i /><i /><i className={styles.artBarHot} /></span>
      </span>
    </a>
  );
}
