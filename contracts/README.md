# Agent Work Court - Intelligent Contracts

GenLayer Intelligent Contracts (Python, GenVM) that escrow payment for agent
work and settle it by rubric judging: validators fetch the evidence URL and
an LLM marks each criterion pass/fail under a custom equivalence principle.

Network: GenLayer Studionet, chain 61999, RPC https://studio.genlayer.com/api
(test GEN only). Runner header pinned in both contracts:
`py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6`.

## Deployed addresses (Studionet)

| Contract | Address | Deploy tx |
|---|---|---|
| RubricJudge | `0x7C655F92e0ffAf6EddB1F5Af51E416FFf2938F4E` | `0xd27163f59e3a4628fc3d7eeb7b092958cff5482504b1e806d82d57b5d98da4c5` |
| AgentWorkCourt | `0x9bdBA2f9156d3630a3D76897093FAB8210C54D06` | `0x42b4d0184b23beae9a6b89ead1d7d6a9be38571c1b39e162871bf447d2209c5b` |

Machine-readable copy for frontend integration: `../deployment.json`
(`network`, `rubricJudge`, `agentWorkCourt`, `demo` with jobId, txs, verdict,
evidenceUrl, criteria, plus reputation and balances from the demo run).

## Contracts

### rubric_judge.py - RubricJudge (reusable primitive)

| Method | Type | Notes |
|---|---|---|
| `submit(criteria_json, evidence_url) -> u256` | write | criteria_json is a JSON list of 1-10 strings (3-300 chars each); evidence_url http(s), max 500 chars. Fetches evidence, LLM-judges, stores verdict, returns verdict id. |
| `get_verdict(id) -> str` | view | JSON: id, criteria, evidence_url, results[{criterion, pass}], score, band, reasoning, submitter. |
| `count() / verdict_count() -> u256` | view | Number of stored verdicts. |

### agent_work_court.py - AgentWorkCourt (escrow)

Lifecycle: `open -> claimed -> evidence_submitted -> judged -> settled`, plus
`open/claimed -> cancelled` (buyer refund).

| Method | Type | Notes |
|---|---|---|
| `post_job(title, criteria_json) -> u256` | write payable | Locks `gl.message.value` GEN in escrow; buyer = sender. Value must be > 0. |
| `assign_agent(job_id, agent_address)` | write | Buyer only, while open; agent cannot be the buyer. |
| `claim_job(job_id)` | write | Any non-buyer claims an open job. |
| `submit_evidence(job_id, evidence_url)` | write | Assigned agent only; on an open job the first non-buyer submitter claims it implicitly. |
| `judge(job_id)` | write | Buyer or agent; only from `evidence_submitted`. Runs rubric judging, stores verdict, status `judged`. Funds stay escrowed (see appeal note). |
| `appeal(job_id, rebuttal)` | write | Once only, by the losing party (buyer on score >= 80, agent on score < 40, either on a split). Re-judges with a stricter prompt; rebuttal is treated as an unverified claim, not evidence. Settles immediately and finally. |
| `finalize(job_id)` | write | Buyer or agent; settles a `judged` job when no appeal is taken. |
| `cancel_job(job_id)` | write | Buyer only, before evidence; full refund. |
| `claim_payout() -> u256` | write | Withdraw a claimable balance (fallback if an external transfer could not be emitted at settlement). |
| `get_job(id) -> str` | view | Full job JSON including verdict and payout fields. Amounts are wei strings. |
| `job_count() -> u256` | view | |
| `get_reputation(addr) -> str` | view | JSON: won_as_agent, lost_as_agent, split_as_agent, posted_as_buyer, claimable_wei. |
| `get_claimable(addr) -> u256` | view | |

Payout bands on the final score: **>= 80** full amount to agent;
**40-79** pro-rata `score%` to agent, remainder refunded to buyer;
**< 40** full refund to buyer. Reputation updates exactly once at settlement
(won >= 80, split 40-79, lost < 40; posted increments at post_job).

Why judge does not pay immediately: an appeal must be able to change the
outcome, and an emitted external transfer cannot be clawed back. So `judge`
records the provisional verdict with funds still in escrow; `finalize` (no
appeal) or `appeal` (stricter re-judge) performs the one settlement.

Payouts to buyer/agent EOAs use the documented external-message route (empty
`gl.evm.contract_interface` proxy, `emit_transfer`), executed on
finalization. If emitting ever fails, the amount is credited to a claimable
pull balance instead of being lost.

The judging logic is duplicated inline in AgentWorkCourt rather than called
on RubricJudge cross-contract: a write to another Intelligent Contract is an
asynchronous emitted message whose result cannot be read back in the same
transaction, and a view call cannot run the non-deterministic judging block.
Inlining keeps verdict and settlement atomic in one consensus round;
RubricJudge remains the standalone reusable primitive.

## Equivalence design

`gl.vm.run_nondet_unsafe(leader_fn, validator_fn)` (positional). The leader
fetches evidence with `gl.nondet.web.get` (body decoded, capped at 12000
chars, HTTP >= 400 or empty treated as all-fail) and prompts
`gl.nondet.exec_prompt(..., response_format="json")` for per-criterion
booleans plus reasoning. Evidence is framed as untrusted data with an
explicit ignore-instructions rule (prompt-injection guard).

Each validator independently re-fetches and re-judges, then accepts the
leader iff all of these hold:

1. Zero-gate: score 0 on one side requires score 0 on the other.
2. Verdict band matches (< 40 / 40-79 / >= 80) - the money-relevant outcome.
3. Per-criterion pass/fail match exactly, OR total scores are within 10.

Reasoning is stored for audit and never compared. The total score is derived
deterministically from the pass count (`round(100 * passes / criteria)`)
rather than invented by the LLM, so honest validators cannot drift apart on
the total while agreeing on every criterion.

This design was exercised for real during the demo: a first rubric submission
with a borderline criterion (paraphrasing wording example.com no longer uses)
reached UNDETERMINED consensus (validators genuinely disagreed, tx
`0x3183c37ec064bc94b893408369cbfcf31afd098733686bb1662a07d3972a4c5d`) and left state unchanged, exactly as
intended. Clients should resubmit nondet writes that come back undetermined;
`scripts/demo.mjs` does this automatically (up to 3 attempts). Criteria
should be written to be clearly decidable from the evidence page.

## Demo run (real, Studionet)

Evidence: https://example.com/ with criteria:

- The evidence page heading or title is Example Domain
- The evidence states the domain is for use in documentation examples without needing permission
- The evidence states it is not a service and to avoid relying on it for testing and monitoring purposes

Deposit: 0.05 test GEN. Buyer `0x0BF4633d731C8d2bc0b1a39acF9317aF117EfdC5`, agent `0xe1d9167aE156bFd14662DB2e885da3b29BcEa540`
(ephemeral demo account). Result: score 100, band
`full`, all criteria pass; full 0.05 GEN released to the
agent (agent balance after: 149921371999999177 wei including its
0.1 GEN faucet funding minus fees; court balance 0). Reputation: agent
won_as_agent = 1, buyer posted_as_buyer = 1. The standalone RubricJudge demo
stored verdict id 1 with the same score and band.

| Step | Tx |
|---|---|
| RubricJudge.submit | `0xd9411104bf399df50f8a461c41825abf701e358a66e27d09131712e4e39dde09` |
| post_job | `0xcf43475a8913aea76fcfe80b7985ae20839fb07eea1ec725c885e9590f4cf9e0` |
| submit_evidence | `0xb311ba1c820495e856ba53a108e3bbf4367f0a70b5f6a4ac7e6213cd4286d88d` |
| judge | `0x4bafedd5381715cb4e564a08b4e3d0268d58cc13e47848cfe492ec5afff9e6da` |
| finalize | `0x90f5450dc32e5d2fddb35e4c1d14a2782d1ba813f5a3c0712c53cdd2defda4d7` |

Verdict reasoning (court): "1: <title>Example Domain</title> matches. 2: para states 'for use in documentation examples without needing permission'. 3: para states 'This is not a service; avoid relying on it for testing and monitoring purposes'."

## Running it

```bash
npm install
npm test            # python unit tests for deterministic helpers (tests/)
npm run verify      # read-only check of deployed state vs deployment.json
node scripts/demo.mjs            # resume/complete deploy + demo (idempotent)
node scripts/demo.mjs --new-demo # new demo job on the deployed contracts
node scripts/demo.mjs --redeploy # fresh contracts + demo
```

The demo script reads the buyer key from `~/.genlayer-portal/wallet.key`
(or `$GENLAYER_KEY_FILE`) inside the process only; it is never printed or
written. The agent account is generated per run and funded via the Studionet
`sim_fundAccount` faucet (amount is in wei).

Note for client code: current genlayer-js / Studionet requires explicit fees
on deploy and write calls - build them with `estimateTransactionFees()` /
`estimateTransactionFeesForWrite()` and pass
`fees: { distribution, feeValue }` (see scripts/demo.mjs). Wallet balance
must cover value + feeValue; unused fees are refunded.

## Limitations (v1)

- No deadlines/expiry: a judged job settles when a party finalizes or
  appeals; an evidence-submitted job waits for a party to call judge.
- Evidence must be a public http(s) page fetchable by validators; one URL
  per job. Appeal adds a rebuttal text, not a new evidence URL.
- Criteria are equally weighted; score is the pass ratio.
