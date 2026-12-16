// genlayer-js is loaded lazily so the first paint stays light on a phone.
async function sdk() {
  const [{ createClient }, { studionet }] = await Promise.all([
    import("genlayer-js"),
    import("genlayer-js/chains"),
  ]);
  return { createClient, studionet };
}
import { CONFIG, HAS_CONTRACT } from "./config";
import { DEMO_JOBS, DEMO_REPUTATION } from "./demo";
import type { CourtData, CriterionResult, Job, JobStatus, Reputation } from "./types";

/* ------------------------------------------------------------------ */
/* Client                                                              */
/* ------------------------------------------------------------------ */

type EthProvider = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

export function injectedProvider(): EthProvider | null {
  const w = window as unknown as { ethereum?: EthProvider };
  return w.ethereum ?? null;
}

async function readClient() {
  const { createClient, studionet } = await sdk();
  return createClient({ chain: studionet, endpoint: CONFIG.rpcUrl });
}

async function writeClient(account: string) {
  const { createClient, studionet } = await sdk();
  const provider = injectedProvider();
  return createClient({
    chain: studionet,
    endpoint: CONFIG.rpcUrl,
    account: account as `0x${string}`,
    ...(provider ? { provider: provider as never } : {}),
  });
}

export async function connectWallet(): Promise<string> {
  const provider = injectedProvider();
  if (!provider) throw new Error("No injected wallet found. Install MetaMask or use the copyable call payload below.");
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  if (!accounts?.length) throw new Error("Wallet returned no account.");
  return accounts[0];
}

/* ------------------------------------------------------------------ */
/* Normalisation: contract return shapes vary (JSON string, Map,       */
/* plain object, bigint amounts in wei). Coerce defensively.           */
/* ------------------------------------------------------------------ */

function toPlain(v: unknown): unknown {
  if (v instanceof Map) {
    const o: Record<string, unknown> = {};
    v.forEach((val, key) => { o[String(key)] = toPlain(val); });
    return o;
  }
  if (Array.isArray(v)) return v.map(toPlain);
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "string") {
    const t = v.trim();
    if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
      try { return toPlain(JSON.parse(t)); } catch { return v; }
    }
  }
  return v;
}

const asObj = (v: unknown): Record<string, unknown> => {
  const p = toPlain(v);
  return p && typeof p === "object" && !Array.isArray(p) ? (p as Record<string, unknown>) : {};
};
const pick = (o: Record<string, unknown>, keys: string[]): unknown => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  return undefined;
};
const asStr = (v: unknown, fallback = ""): string => (v === undefined || v === null ? fallback : String(v));
const asNum = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
/** GEN amounts may come back in wei (1e18) or whole GEN. Heuristic: > 1e12 => wei. */
const asGen = (v: unknown): number | null => {
  const n = asNum(v);
  if (n === null) return null;
  return n > 1e12 ? n / 1e18 : n;
};
/** Fields the contract names *_wei are always wei, even for tiny escrows. */
const asWeiGen = (v: unknown): number | null => {
  const n = asNum(v);
  return n === null ? null : n / 1e18;
};
const asList = (v: unknown): string[] => {
  const p = toPlain(v);
  if (Array.isArray(p)) return p.map((x) => asStr(x)).filter(Boolean);
  if (typeof p === "string") return p.split(/\r?\n|;/).map((s) => s.replace(/^[-*\d.)\s]+/, "").trim()).filter(Boolean);
  return [];
};

function normStatus(raw: unknown, job: Partial<Job>): JobStatus {
  const s = asStr(raw).toLowerCase().replace(/[\s-]+/g, "_");
  if (["open", "posted", "funded", "created"].includes(s)) return "open";
  if (s === "claimed") return "claimed";
  if (s === "cancelled" || s === "canceled") return "cancelled";
  if (["evidence_submitted", "submitted", "in_review", "delivered"].includes(s)) return "evidence_submitted";
  if (["judging", "in_judgment", "consensus"].includes(s)) return "judging";
  if (["judged", "verdict", "decided"].includes(s)) return "judged";
  if (["appealed", "appeal", "under_appeal"].includes(s)) return "appealed";
  if (["settled", "released", "paid", "closed", "complete", "completed"].includes(s)) return "settled";
  if (["refunded", "refund"].includes(s)) return "refunded";
  if (job.score !== null && job.score !== undefined) return "judged";
  if (job.evidenceUrl) return "evidence_submitted";
  return s ? "unknown" : "open";
}

function normResults(raw: unknown, criteria: string[]): CriterionResult[] {
  const p = toPlain(raw);
  if (!Array.isArray(p)) return [];
  return p.map((item, i) => {
    if (item && typeof item === "object") {
      const o = item as Record<string, unknown>;
      const score = asNum(pick(o, ["score", "points", "value"]));
      const passedRaw = pick(o, ["passed", "pass", "met", "ok"]);
      return {
        criterion: asStr(pick(o, ["criterion", "name", "text", "label"]), criteria[i] ?? `Criterion ${i + 1}`),
        passed: typeof passedRaw === "boolean" ? passedRaw : score !== null ? score >= 50 : null,
        score,
        note: asStr(pick(o, ["note", "reason", "reasoning", "comment", "evidence"])),
      };
    }
    const score = asNum(item);
    return { criterion: criteria[i] ?? `Criterion ${i + 1}`, passed: score !== null ? score >= 50 : null, score, note: "" };
  });
}

export function normalizeJob(raw: unknown, fallbackId: number): Job {
  const o = asObj(raw);
  const criteria = asList(pick(o, ["criteria", "rubric", "requirements"]));
  // Contract shape: verdict is null or {results:[{criterion,pass}], score, band, reasoning}
  const verdictObj = asObj(o.verdict);
  const scoreRaw = asNum(pick(verdictObj, ["score"]) ?? pick(o, ["score", "overall_score", "total_score"]));
  const score = scoreRaw === null ? null : scoreRaw <= 1 && scoreRaw > 0 ? Math.round(scoreRaw * 100) : Math.round(scoreRaw);
  const band = asStr(pick(verdictObj, ["band"])).toLowerCase();
  const escrowGen =
    asWeiGen(pick(o, ["amount_wei", "escrow_wei"])) ??
    asGen(pick(o, ["escrow", "escrow_gen", "amount", "value", "reward", "budget"])) ?? 0;
  const statusRaw = pick(o, ["status", "state", "phase"]);
  const settledPayoutAgent = asWeiGen(pick(o, ["agent_payout_wei"])) ?? asGen(pick(o, ["payout_agent", "agent_payout"]));
  const settledPayoutBuyer = asWeiGen(pick(o, ["buyer_refund_wei"])) ?? asGen(pick(o, ["payout_buyer", "buyer_refund"]));
  const job: Job = {
    id: asNum(pick(o, ["id", "job_id", "jobId"])) ?? fallbackId,
    title: asStr(pick(o, ["title", "name", "job_title"]), `Job #${fallbackId}`),
    brief: asStr(pick(o, ["brief", "description", "details", "task"])),
    criteria,
    escrowGen,
    status: "open",
    buyer: asStr(pick(o, ["buyer", "poster", "client", "owner", "creator"])),
    agent: asStr(pick(o, ["agent", "worker", "assignee", "submitter", "freelancer"])),
    evidenceUrl: asStr(pick(o, ["evidence_url", "evidenceUrl", "evidence", "submission_url"])),
    score,
    verdict:
      band === "full" ? "RELEASE" : band === "split" ? "SPLIT" : band === "refund" ? "REFUND"
      : asStr(typeof o.verdict === "string" ? o.verdict : pick(o, ["outcome", "decision"])).toUpperCase(),
    reasoning: asStr(pick(verdictObj, ["reasoning"]) ?? pick(o, ["reasoning", "reason", "explanation"])),
    results: normResults(pick(verdictObj, ["results"]) ?? pick(o, ["results", "criterion_results", "per_criterion"]), criteria),
    payoutAgentGen: null,
    payoutBuyerGen: null,
    appealUsed: Boolean(pick(o, ["appeal_used", "appealed", "appealUsed"]) ?? false),
    deadline: asStr(pick(o, ["deadline", "due", "expires_at"])),
  };
  job.status = normStatus(statusRaw, job);
  if (!job.verdict && job.score !== null) {
    job.verdict = job.score >= 80 ? "RELEASE" : job.score >= 40 ? "SPLIT" : "REFUND";
  }
  // Payout bands in the contract: >=80 full release, 40-79 split by score, <40 refund.
  // Before settlement the *_wei payout fields are "0", so project from the band.
  if (job.status === "settled" && (settledPayoutAgent !== null || settledPayoutBuyer !== null)) {
    job.payoutAgentGen = settledPayoutAgent ?? 0;
    job.payoutBuyerGen = settledPayoutBuyer ?? 0;
  } else if (job.score !== null && escrowGen > 0) {
    const share = job.score >= 80 ? 1 : job.score >= 40 ? job.score / 100 : 0;
    job.payoutAgentGen = Math.round(escrowGen * share * 1e6) / 1e6;
    job.payoutBuyerGen = Math.round((escrowGen - job.payoutAgentGen) * 1e6) / 1e6;
  }
  return job;
}

function normalizeReputation(raw: unknown, agent: string): Reputation | null {
  const o = asObj(raw);
  if (!Object.keys(o).length) return null;
  // Contract shape: {address, won_as_agent, lost_as_agent, split_as_agent,
  // posted_as_buyer, claimable_wei}. No average score or earnings total is
  // stored on-chain, so those stay null for live data rather than invented.
  const wins = asNum(pick(o, ["won_as_agent", "wins", "won"])) ?? 0;
  const losses = asNum(pick(o, ["lost_as_agent", "losses", "lost"])) ?? 0;
  const splits = asNum(pick(o, ["split_as_agent", "splits"])) ?? 0;
  const avgRaw = asNum(pick(o, ["avg_score", "average_score", "avgScore"]));
  return {
    agent: asStr(pick(o, ["address", "agent", "wallet"]), agent),
    label: asStr(pick(o, ["label", "name", "handle"]), shortAddr(agent)),
    jobsJudged: asNum(pick(o, ["jobs_judged", "total_jobs", "judged"])) ?? wins + losses + splits,
    avgScore: avgRaw === null ? null : avgRaw <= 1 && avgRaw > 0 ? Math.round(avgRaw * 100) : Math.round(avgRaw),
    genEarned: asGen(pick(o, ["gen_earned", "earned", "total_earned"])),
    wins,
    splits,
    losses,
    postedAsBuyer: asNum(pick(o, ["posted_as_buyer", "posted"])) ?? 0,
    claimableGen: asWeiGen(pick(o, ["claimable_wei"])) ?? 0,
  };
}

export const shortAddr = (a: string) =>
  a && a.length > 14 ? `${a.slice(0, 8)}…${a.slice(-4)}` : a || "—";

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

const demoData = (note: string): CourtData => ({
  mode: "demo",
  jobs: DEMO_JOBS,
  reputation: DEMO_REPUTATION,
  note,
});

export async function loadCourtData(): Promise<CourtData> {
  if (!HAS_CONTRACT) {
    return demoData(
      "No AgentWorkCourt address configured yet (deployment.json pending). Showing the demo dataset so the full flow is explorable. Nothing here is on-chain.",
    );
  }
  try {
    const client = await readClient();
    const address = CONFIG.agentWorkCourt as `0x${string}`;
    const countRaw = await client.readContract({ address, functionName: "job_count", args: [] });
    const count = Math.max(0, Math.min(200, Number(toPlain(countRaw)) || 0));
    if (count === 0) {
      return demoData(
        `Live read OK: AgentWorkCourt ${shortAddr(address)} on Studionet reports job_count = 0, so no case has been posted yet. Showing the demo docket (case #1 mirrors the real demo job) until the first post_job lands — hit Refresh from chain after posting.`,
      );
    }
    const jobs: Job[] = [];
    for (let i = 1; i <= count; i++) { // contract job ids start at 1
      try {
        const raw = await client.readContract({ address, functionName: "get_job", args: [i] });
        jobs.push(normalizeJob(raw, i));
      } catch {
        /* skip unreadable job, keep the rest */
      }
    }
    // Reputation for every distinct agent seen on-chain.
    const agents = [...new Set(jobs.map((j) => j.agent).filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a)))];
    const reputation: Reputation[] = [];
    for (const agent of agents.slice(0, 25)) {
      try {
        const raw = await client.readContract({ address, functionName: "get_reputation", args: [agent] });
        const rep = normalizeReputation(raw, agent);
        if (rep) reputation.push(rep);
      } catch { /* reputation is best-effort */ }
    }
    reputation.sort((a, b) => b.wins - a.wins || b.jobsJudged - a.jobsJudged);
    return {
      mode: "live",
      jobs,
      reputation,
      note: `Live read from AgentWorkCourt ${shortAddr(address)} on GenLayer Studionet (chain ${CONFIG.chainId}): ${count} job(s) on-chain.`,
    };
  } catch (e) {
    return demoData(
      `Contract address is configured but the Studionet read failed (${e instanceof Error ? e.message.slice(0, 140) : "unknown error"}). Showing demo data instead — nothing below is on-chain.`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* Writes: real wallet path when possible, exact payload always.       */
/* ------------------------------------------------------------------ */

export interface CallPayload {
  functionName: string;
  args: unknown[];
  valueGen: number;
}

export function payloadSnippet(p: CallPayload): string {
  const addr = CONFIG.agentWorkCourt || "<AGENT_WORK_COURT_ADDRESS from deployment.json>";
  const valueLine = p.valueGen > 0 ? `\n  value: BigInt(Math.round(${p.valueGen} * 1e18)), // escrow in wei` : "";
  return [
    `// npm i genlayer-js   (GenLayer Studionet, chain ${CONFIG.chainId})`,
    `import { createClient } from "genlayer-js";`,
    `import { studionet } from "genlayer-js/chains";`,
    ``,
    `const client = createClient({`,
    `  chain: studionet,`,
    `  endpoint: "${CONFIG.rpcUrl}",`,
    `  account: "<YOUR_WALLET_ADDRESS>",`,
    `  provider: window.ethereum, // injected wallet signs`,
    `});`,
    ``,
    `const txHash = await client.writeContract({`,
    `  address: "${addr}",`,
    `  functionName: "${p.functionName}",`,
    `  args: ${JSON.stringify(p.args)},${valueLine}`,
    `});`,
    `console.log("tx", txHash);`,
  ].join("\n");
}

export async function sendWrite(account: string, p: CallPayload): Promise<string> {
  if (!HAS_CONTRACT) throw new Error("No contract address configured yet — deploy first, then sync deployment.json. The payload below is the exact call to send.");
  const client = await writeClient(account);
  const hash = await client.writeContract({
    address: CONFIG.agentWorkCourt as `0x${string}`,
    functionName: p.functionName,
    args: p.args as never[],
    ...(p.valueGen > 0 ? { value: BigInt(Math.round(p.valueGen * 1e18)) } : {}),
  });
  return String(hash);
}
