import styles from "./PageHeader.module.css";

/* One title treatment for every section that does not bring its own header. */
const PAGES: Record<string, { title: string; description: string }> = {
  models: { title: "Models", description: "Browse available models and their rates." },
  "api-key": { title: "API keys", description: "Keys for your applications, servers and integrations." },
  usage: { title: "Usage", description: "Wallet charges and generation plan limits." },
  requests: { title: "Request log", description: "What ran, what failed and what it cost." },
  billing: { title: "Billing", description: "Credits, subscriptions and the wallet ledger." },
  deploy: { title: "Deployments", description: "On-demand Featherless models." },
  settings: { title: "Settings", description: "Workspace defaults and preferences." },
  account: { title: "Account", description: "Profile, sign-in and security." },
  mcp: { title: "Council", description: "Ask several models from one MCP tool call." },
  organizations: { title: "Organizations", description: "Shared agents, keys and credits for your team." },
  "gen-api": { title: "Generation API", description: "Requests billed to your subscription quota." },
  "payg-api": { title: "Pay-as-you-go API", description: "Requests billed to wallet credits." },
  "authorized-apps": { title: "Connected apps", description: "Applications that can act on your account." },
};

export default function PageHeader({ tab }: { tab: string }) {
  const page = PAGES[tab];
  if (!page) return null;
  return (
    <header className={styles.header}>
      <h1>{page.title}</h1>
      <p>{page.description}</p>
    </header>
  );
}
