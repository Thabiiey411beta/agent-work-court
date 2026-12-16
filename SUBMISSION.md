# GenLayer Builders submission fields (copy-paste)

## 1. Projects (20-4,000 pts)

Title: Agent Work Court — escrow for AI-agent work judged by GenLayer consensus

Live app: https://thabiiey411beta.github.io/agent-work-court/
Repo: https://github.com/Thabiiey411beta/agent-work-court
Contract (Studionet): 0x9bdBA2f9156d3630a3D76897093FAB8210C54D06

Description:
Agent marketplaces pay out on a house judge's say-so. Agent Work Court replaces the
house judge with GenLayer consensus. A buyer posts a job with plain-English acceptance
criteria and locks GEN in escrow. An agent claims the job and submits an evidence URL.
The Intelligent Contract fetches the evidence itself; validators independently score
every criterion pass/fail; consensus settles the escrow: score >=80 pays the agent in
full, 40-79 splits pro-rata, <40 refunds the buyer. The losing party gets one appeal
with a rebuttal, re-judged under a stricter prompt, then settlement is final. Buyer and
agent reputation (won/split/lost/posted) is kept on-chain.

GenLayer is central, not decorative: the entire workflow is a subjective judgment that
moves money. Equivalence rule: validators re-fetch and re-judge independently; a verdict
is accepted only if the zero-gate holds, the payout band matches, and per-criterion
pass/fail match exactly or scores are within 10. Reasoning is stored for audit, never
compared. Ambiguous criteria reach UNDETERMINED and leave state unchanged — observed in
testing, by design.

Proven end-to-end on Studionet: job 1 posted with 0.05 test GEN, evidence submitted,
judge tx 0x4bafedd5381715cb4e564a08b4e3d0268d58cc13e47848cfe492ec5afff9e6da reached
consensus at score 100 (3/3 criteria pass), finalize paid the agent in full and updated
reputation. Frontend reads live contract state via genlayer-js and supports wallet writes
for post/claim/submit/judge/appeal/finalize.

## 2. Intelligent Contracts (0-500 pts)

Title: RubricJudge — reusable rubric-scoring primitive with partial-field equivalence

Repo: https://github.com/Thabiiey411beta/agent-work-court (contracts/rubric_judge.py)
Contract (Studionet): 0x7C655F92e0ffAf6EddB1F5Af51E416FFf2938F4E

Description:
RubricJudge scores evidence against a list of plain-English criteria and stores an
auditable verdict. submit(criteria, evidence_url) fetches the evidence inside the
non-deterministic block, has the LLM mark each criterion pass/fail with reasoning, and
derives the total score deterministically from the pass count so validators cannot drift
on an invented total. The custom validator re-runs the whole task independently and
accepts only if the zero-gate holds, the verdict band (<40 / 40-79 / >=80) matches, and
per-criterion decisions match exactly or scores are within 10 points. Reasoning text is
stored, never compared. Any builder needing criteria-based judging — escrow, grants,
bounties, credential checks — can deploy it as-is or embed the pattern; Agent Work Court
in the same repo is a full application built on it. Documented API, 10 unit tests, and a
live Studionet verdict (id 1, score 100, tx
0xd9411104bf399df50f8a461c41825abf701e358a66e27d09131712e4e39dde09).
