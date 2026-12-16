export type JobStatus =
  | "open"
  | "claimed"
  | "evidence_submitted"
  | "judging"
  | "judged"
  | "appealed"
  | "settled"
  | "refunded"
  | "cancelled"
  | "unknown";

export interface CriterionResult {
  criterion: string;
  passed: boolean | null; // null = not judged yet
  score: number | null; // 0-100
  note: string;
}

export interface Job {
  id: number;
  title: string;
  brief: string;
  criteria: string[];
  escrowGen: number;
  status: JobStatus;
  buyer: string;
  agent: string; // "" if unassigned
  evidenceUrl: string;
  score: number | null; // overall 0-100
  verdict: string; // e.g. "RELEASE", "SPLIT", "REFUND", ""
  reasoning: string;
  results: CriterionResult[];
  payoutAgentGen: number | null;
  payoutBuyerGen: number | null;
  appealUsed: boolean;
  deadline: string;
}

export interface Reputation {
  agent: string;
  label: string;
  jobsJudged: number;
  avgScore: number | null; // demo only; contract stores win/split/loss counts
  genEarned: number | null; // demo only
  wins: number;
  splits: number;
  losses: number;
  postedAsBuyer: number;
  claimableGen: number;
}

export type DataMode = "live" | "demo";

export interface CourtData {
  mode: DataMode;
  jobs: Job[];
  reputation: Reputation[];
  note: string; // why demo / live details, shown in UI
}
