import styles from "./SparkboxesComingSoon.module.css";

export default function SparkboxesComingSoon() {
  return (
    <section className={styles.page} aria-labelledby="spark-preview-title">
      <header className={styles.hero}>
        <div>
          <span className={styles.status}>Coming soon</span>
          <h1 id="spark-preview-title">Sparkboxes</h1>
          <h2>Your model. Your endpoint. Zero idle compute.</h2>
          <p>Serverless CPU infrastructure for open-weight AI models. Deploy a dedicated inference endpoint without managing servers, and automatically scale to zero between requests.</p>
        </div>
        <svg className={styles.art} viewBox="0 0 320 220" role="img" aria-label="A Sparkbox receives inference requests and scales compute on demand">
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M160 18 278 78 160 138 42 78Z" fill="var(--surface-2)"/>
            <path d="M42 78v64l118 60 118-60V78M160 138v64"/>
            <path d="m42 110 118 60 118-60" opacity=".35"/>
            <path d="M12 78h22m252 0h22M160 4v8" strokeDasharray="4 4"/>
          </g>
          <path d="m170 42-36 40h25l-9 32 40-46h-27z" fill="#fcd704" stroke="#a88d00" strokeLinejoin="round"/>
          <g fill="currentColor"><circle cx="59" cy="122" r="3"/><circle cx="70" cy="128" r="3"/><circle cx="81" cy="134" r="3"/></g>
        </svg>
      </header>
      <section className={styles.section} aria-labelledby="spark-flow-title">
        <h2 id="spark-flow-title">From model to API</h2>
        <ol className={styles.flow}>
          <li><span>01 / Model</span><strong>Bring your model</strong><p>Choose a supported open-weight model and inference runtime.</p></li>
          <li><span>02 / Deploy</span><strong>Create a Sparkbox</strong><p>Configure CPU and memory for your workload.</p></li>
          <li><span>03 / Inference</span><strong>Call your endpoint</strong><p>Send requests to a dedicated API endpoint that wakes on demand.</p></li>
          <li><span>04 / Idle</span><strong>Scale to zero</strong><p>Compute shuts down automatically after the keep-alive window.</p></li>
        </ol>
      </section>
      <div className={styles.features}>
        <div><strong>CPU-native</strong><p>Designed for efficient inference without dedicated GPUs.</p></div>
        <div><strong>Multiple runtimes</strong><p>Support for language, embedding and other model workloads.</p></div>
        <div><strong>Managed infrastructure</strong><p>Focus on your model rather than server provisioning.</p></div>
      </div>
      <p className={styles.footer}>Sparkboxes is currently in development and is not yet generally available.</p>
    </section>
  );
}
