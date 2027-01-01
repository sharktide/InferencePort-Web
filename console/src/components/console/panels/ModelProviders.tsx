"use client";

import { useState } from "react";
import { dataPolicyBadge, modelProviders, providerLogoUrl, type DataPolicyTone, type ModelProvider } from "../../../lib/modelProviders";
import styles from "./Panel.module.css";

const VETTED_LABEL = "Vetted by InferencePort Trust & Safety";

function ProviderLogo({ provider, theme }: { provider: ModelProvider; theme: "light" | "dark" }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.modelProviderLogo}>
    {failed
      ? <span aria-hidden="true">{provider.name.slice(0, 1).toUpperCase()}</span>
      : <img src={providerLogoUrl(provider.domain, theme)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
  </span>;
}

const SHIELD = "M12 3 4.5 6v5.6c0 4.6 3.1 8.2 7.5 9.4 4.4-1.2 7.5-4.8 7.5-9.4V6z";
const CHECK = "m8.7 11.8 2.3 2.3 4.4-4.5";

// Same shields as scripts/marketplace-providers.js.
function Shield({ tone }: { tone: DataPolicyTone }) {
  return <svg className={styles.dataPolicyShield} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={SHIELD} fill={tone === "zdr" ? "currentColor" : "none"} />
    {tone === "zdr" && <path d={CHECK} stroke="var(--surface, #fff)" />}
    {tone === "ok" && <path d={CHECK} />}
    {tone === "warn" && <path d="M12 8v4.6M12 16h.01" />}
    {tone === "unknown" && <path d="M10 9.7a2 2 0 1 1 2.8 1.9c-.5.3-.8.6-.8 1.2M12 16.2h.01" />}
  </svg>;
}

export function ModelDataPolicy({ policy }: { policy: unknown }) {
  const badge = dataPolicyBadge(policy);
  if (!badge) return null;

  return (
    <section className={styles.modelProviders} aria-label="Data handling">
      <h3 className={styles.modelProvidersHeading}>Data handling</h3>
      <p className={`${styles.dataPolicy} ${styles[`dataPolicy_${badge.tone}`]}`}>
        <Shield tone={badge.tone} />
        <span>{badge.label}</span>
      </p>
      <p className={styles.dataPolicyNote}>{badge.note}</p>
    </section>
  );
}

export default function ModelProviders({ providers, theme }: { providers: unknown; theme: "light" | "dark" }) {
  const entries = modelProviders(providers);
  if (!entries.length) return null;

  return (
    <section className={styles.modelProviders} aria-label="Inference providers">
      <h3 className={styles.modelProvidersHeading}>Providers</h3>
      <ul className={styles.modelProvidersList}>
        {entries.map((provider) => (
          <li key={provider.domain}>
            <a className={styles.modelProviderLink} href={provider.website} target="_blank" rel="noopener noreferrer">
              <ProviderLogo key={provider.domain + theme} provider={provider} theme={theme} />
              <span className={styles.modelProviderIdentity}>
                <span className={styles.modelProviderName}>
                  {provider.name}
                  <span className={styles.modelProviderVerified} title={VETTED_LABEL}>
                    <svg viewBox="0 0 24 24" role="img" aria-label={VETTED_LABEL} width="17" height="17">
                      <path fill="currentColor" d="M12 1.5l3.1 2.7 4.1.3 1.1 4 2.2 3.5-2.2 3.5-1.1 4-4.1.3L12 22.5l-3.1-2.7-4.1-.3-1.1-4L1.5 12l2.2-3.5 1.1-4 4.1-.3z"/>
                      <path d="m7.6 12 2.9 2.9 5.9-5.9" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </span>
                </span>
                <span className={styles.modelProviderDomain}>{provider.domain}</span>
              </span>
              <svg className={styles.modelProviderExternal} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 17 17 7M7 7h10v10"/>
              </svg>
              <span className={styles.modelProviderSrOnly}> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
