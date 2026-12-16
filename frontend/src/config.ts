import { DEPLOYMENT } from "./deployment";

// Contract configuration. Priority: Vite env overrides, then the baked
// deployment (src/deployment.ts, synced from ../deployment.json).
// If no address is configured the app falls back to demo data and says so.
const env = import.meta.env as Record<string, string | undefined>;

const clean = (v?: string) => (v && /^0x[0-9a-fA-F]{40}$/.test(v.trim()) ? v.trim() : "");

export const CONFIG = {
  agentWorkCourt: clean(env.VITE_AGENT_WORK_COURT_ADDRESS) || clean(DEPLOYMENT.agentWorkCourt),
  rubricJudge: clean(env.VITE_RUBRIC_JUDGE_ADDRESS) || clean(DEPLOYMENT.rubricJudge),
  rpcUrl: env.VITE_GENLAYER_RPC_URL || DEPLOYMENT.rpcUrl,
  chainId: DEPLOYMENT.chainId,
  network: DEPLOYMENT.network,
  deployTx: DEPLOYMENT.deployTx,
} as const;

export const HAS_CONTRACT = CONFIG.agentWorkCourt.length > 0;
