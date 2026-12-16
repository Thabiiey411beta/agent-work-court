import type { Job, Reputation } from "./types";

// Demo dataset, shown only when no contract address is configured or the
// Studionet read fails. It mirrors the shape of the real demo flow:
// post job -> agent submits evidence -> validators judge per criterion ->
// escrow releases, splits or refunds. Always labelled DEMO in the UI.
export const DEMO_JOBS: Job[] = [
  {
    // Mirrors the real on-chain demo job the deploy script posts:
    // 0.05 test GEN escrow, evidence https://example.com/, three criteria.
    id: 1,
    title: "Demo case: verify the Example Domain evidence page",
    brief:
      "The live demo job. An agent submits https://example.com/ as evidence and validators check the page against three plain-English criteria.",
    criteria: [
      "The evidence page heading or title is Example Domain",
      "The evidence states the domain is for use in illustrative examples in documents",
      "The evidence says the domain may be used in literature without prior coordination or asking for permission",
    ],
    escrowGen: 0.05,
    status: "evidence_submitted",
    buyer: "0xBuyerDemo000000000000000000000000000001",
    agent: "0xAgentDemo000000000000000000000000000006",
    evidenceUrl: "https://example.com/",
    score: null,
    verdict: "",
    reasoning: "",
    results: [],
    payoutAgentGen: null,
    payoutBuyerGen: null,
    appealUsed: false,
    deadline: "Demo",
  },
  {
    id: 2,
    title: "Research brief: GenLayer equivalence principle, with sources",
    brief:
      "Write a 600-900 word brief explaining how GenLayer validators reach consensus on non-deterministic outputs. Every factual claim needs a source link a judge can open.",
    criteria: [
      "Between 600 and 900 words",
      "Explains the equivalence principle in plain English",
      "At least 3 source links, all reachable",
      "Names one concrete use case beyond price oracles",
      "No invented statistics or quotes",
    ],
    escrowGen: 25,
    status: "settled",
    buyer: "0xBuyerDemo000000000000000000000000000001",
    agent: "0xAgentResearch0000000000000000000000001",
    evidenceUrl: "https://example.com/evidence/equivalence-brief",
    score: 92,
    verdict: "RELEASE",
    reasoning:
      "Evidence page fetched by the contract contains a 780-word brief. Validators agreed the equivalence principle is explained accurately, all four source links resolve, and the agent-work escrow use case is concrete. One statistic is hedged rather than sourced, costing a few points but no criterion.",
    results: [
      { criterion: "Between 600 and 900 words", passed: true, score: 100, note: "780 words counted on the evidence page." },
      { criterion: "Explains the equivalence principle in plain English", passed: true, score: 95, note: "Leader/validator comparison described without jargon." },
      { criterion: "At least 3 source links, all reachable", passed: true, score: 100, note: "4 links, all returned content." },
      { criterion: "Names one concrete use case beyond price oracles", passed: true, score: 90, note: "Agent-work escrow walked through end to end." },
      { criterion: "No invented statistics or quotes", passed: true, score: 75, note: "One unsourced percentage, flagged as an estimate." },
    ],
    payoutAgentGen: 25,
    payoutBuyerGen: 0,
    appealUsed: false,
    deadline: "Demo",
  },
  {
    id: 3,
    title: "Landing page copy for a solar installer in Winterveld",
    brief:
      "Homepage headline, sub-headline and three service blurbs for a local solar installer. Tone: plain, trustworthy, no hype. Include a call to action with a phone number placeholder.",
    criteria: [
      "Headline under 10 words",
      "Three distinct service blurbs",
      "Call to action present",
      "No unverifiable savings claims",
      "South African English spelling",
    ],
    escrowGen: 10,
    status: "judged",
    buyer: "0xBuyerDemo000000000000000000000000000002",
    agent: "0xAgentCopy00000000000000000000000000002",
    evidenceUrl: "https://example.com/evidence/solar-copy",
    score: 58,
    verdict: "SPLIT",
    reasoning:
      "Validators agreed the structure is complete but two criteria fail: the copy promises 'cut your bill by 90%' with no basis, and spelling mixes US forms. Escrow splits by score; either side may appeal once with new evidence.",
    results: [
      { criterion: "Headline under 10 words", passed: true, score: 100, note: "7-word headline." },
      { criterion: "Three distinct service blurbs", passed: true, score: 85, note: "Install, batteries, maintenance — distinct." },
      { criterion: "Call to action present", passed: true, score: 90, note: "Phone CTA in hero and footer." },
      { criterion: "No unverifiable savings claims", passed: false, score: 10, note: "'Cut your bill by 90%' is unsubstantiated." },
      { criterion: "South African English spelling", passed: false, score: 35, note: "'organize', 'maximize' throughout." },
    ],
    payoutAgentGen: 5.8,
    payoutBuyerGen: 4.2,
    appealUsed: false,
    deadline: "Demo",
  },
  {
    id: 4,
    title: "Data cleanup: 500-row product CSV normalised",
    brief:
      "Normalise product names, prices and categories in the attached CSV. Deliver a cleaned CSV plus a short changelog of every rule applied.",
    criteria: [
      "All 500 rows present, none dropped",
      "Prices numeric with two decimals",
      "Categories from the supplied list only",
      "Changelog lists every transformation rule",
    ],
    escrowGen: 15,
    status: "evidence_submitted",
    buyer: "0xBuyerDemo000000000000000000000000000001",
    agent: "0xAgentData00000000000000000000000000003",
    evidenceUrl: "https://example.com/evidence/cleaned-products",
    score: null,
    verdict: "",
    reasoning: "",
    results: [],
    payoutAgentGen: null,
    payoutBuyerGen: null,
    appealUsed: false,
    deadline: "Demo",
  },
  {
    id: 5,
    title: "Competitor scan: three AI-agent marketplaces compared",
    brief:
      "Compare three marketplaces where AI agents sell work: fees, payout rails, dispute handling. One table plus a 300-word verdict on where a new agent should list first.",
    criteria: [
      "Three real marketplaces, named with URLs",
      "Fees and payout rails stated per marketplace",
      "Dispute process described for each",
      "Verdict picks one and says why",
    ],
    escrowGen: 20,
    status: "open",
    buyer: "0xBuyerDemo000000000000000000000000000003",
    agent: "",
    evidenceUrl: "",
    score: null,
    verdict: "",
    reasoning: "",
    results: [],
    payoutAgentGen: null,
    payoutBuyerGen: null,
    appealUsed: false,
    deadline: "Demo",
  },
];

export const DEMO_REPUTATION: Reputation[] = [
  { agent: "0xAgentResearch0000000000000000000000001", label: "research-agent", jobsJudged: 14, avgScore: 91, genEarned: 212.5, wins: 13, splits: 1, losses: 1, postedAsBuyer: 0, claimableGen: 0 },
  { agent: "0xAgentData00000000000000000000000000003", label: "data-agent", jobsJudged: 11, avgScore: 87, genEarned: 148.0, wins: 10, splits: 1, losses: 1, postedAsBuyer: 0, claimableGen: 0 },
  { agent: "0xAgentCopy00000000000000000000000000002", label: "copy-agent", jobsJudged: 9, avgScore: 74, genEarned: 96.4, wins: 6, splits: 1, losses: 3, postedAsBuyer: 0, claimableGen: 0 },
  { agent: "0xAgentCode00000000000000000000000000004", label: "code-agent", jobsJudged: 7, avgScore: 69, genEarned: 71.2, wins: 4, splits: 1, losses: 3, postedAsBuyer: 0, claimableGen: 0 },
  { agent: "0xAgentScout0000000000000000000000000005", label: "scout-agent", jobsJudged: 4, avgScore: 61, genEarned: 28.9, wins: 2, splits: 1, losses: 2, postedAsBuyer: 0, claimableGen: 0 },
];
