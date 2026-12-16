// Deploy RubricJudge + AgentWorkCourt to GenLayer Studionet (chain 61999,
// test GEN only) and run a real end-to-end demo:
//   rubric submit -> post_job (payable) -> submit_evidence -> judge -> finalize
//
// The buyer key is read from a local key file inside this process only and is
// never printed, logged, or written anywhere. The agent is an ephemeral
// account generated per run (its key is not persisted; test GEN only).
//
// Usage: node scripts/demo.mjs [--redeploy] [--new-demo]
// State is written incrementally to ../deployment.json so an interrupted run
// can be resumed by simply running the script again.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAccount, createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const deploymentPath = join(root, "deployment.json");
const args = new Set(process.argv.slice(2));

const EVIDENCE_URL = "https://example.com/";
const CRITERIA = [
  "The evidence page heading or title is Example Domain",
  "The evidence states the domain is for use in documentation examples without needing permission",
  "The evidence states it is not a service and to avoid relying on it for testing and monitoring purposes",
];
const DEPOSIT_WEI = 50_000_000_000_000_000n; // 0.05 test GEN

const jsonSafe = (v) =>
  JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

function loadState() {
  if (existsSync(deploymentPath) && !args.has("--redeploy")) {
    try {
      return JSON.parse(readFileSync(deploymentPath, "utf8"));
    } catch {
      /* fall through to fresh state */
    }
  }
  return {
    network: "studionet",
    chainId: 61999,
    rpc: "https://studio.genlayer.com/api",
    rubricJudge: null,
    agentWorkCourt: null,
    demo: { jobId: null, txs: {}, verdict: null, evidenceUrl: EVIDENCE_URL, criteria: CRITERIA },
  };
}

const state = loadState();
if (args.has("--new-demo")) {
  state.demo = { jobId: null, txs: {}, verdict: null, evidenceUrl: EVIDENCE_URL, criteria: CRITERIA };
}
function save() {
  writeFileSync(deploymentPath, JSON.stringify(state, null, 2) + "\n");
}

// --- accounts (key material stays in process memory) ------------------------
const keyPath =
  process.env.GENLAYER_KEY_FILE || join(homedir(), ".genlayer-portal", "wallet.key");
let rawKey = readFileSync(keyPath, "utf8").trim();
if (!rawKey.startsWith("0x")) rawKey = "0x" + rawKey;
const buyer = createAccount(rawKey);
rawKey = null;
const agent = createAccount(); // ephemeral demo agent, test GEN only
console.log("buyer:", buyer.address);
console.log("agent (ephemeral):", agent.address);

const buyerClient = createClient({ chain: studionet, account: buyer });
const agentClient = createClient({ chain: studionet, account: agent });
const readClient = createClient({ chain: studionet });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(label, fn, attempts = 4) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      console.log(`${label}: attempt ${i} failed: ${msg.slice(0, 300)}`);
      if (i < attempts) await sleep(5000 * i);
    }
  }
  throw lastErr;
}

async function waitTx(hash, label, waitUntil = "decided") {
  console.log(`${label}: waiting (${waitUntil}) tx ${hash}`);
  const receipt = await buyerClient.waitForTransactionReceipt({
    hash,
    waitUntil,
    interval: 5000,
    retries: waitUntil === "finalized" ? 180 : 120,
  });
  const STATUS = {5:"ACCEPTED",6:"UNDETERMINED",7:"FINALIZED",8:"CANCELED"};
  const status = receipt.statusName || STATUS[receipt.status] || receipt.status;
  receipt._statusName = status;
  // An undetermined tx later finalizes with a disagree/no-majority result.
  receipt._undetermined =
    status === "UNDETERMINED" ||
    receipt.lifecycle?.outcome === "undetermined" ||
    [2, 5, 7].includes(receipt.result);
  if (receipt._undetermined) receipt._statusName = "UNDETERMINED";
  const exec = receipt.txExecutionResultName || receipt.txExecutionResult;
  console.log(`${label}: status=${status} execution=${exec} result=${receipt.resultName || receipt.result}`);
  // UNDETERMINED is returned to the caller: nondet writes may be resubmitted.
  if (String(exec).toUpperCase().includes("ERROR")) {
    throw new Error(
      `${label} finished with error: ${hash} receipt=${JSON.stringify(jsonSafe(receipt)).slice(0, 2000)}`
    );
  }
  return receipt;
}

function findContractAddress(receipt) {
  const candidates = [];
  const walk = (v, key = "") => {
    if (!v || typeof v !== "object") return;
    for (const [k, val] of Object.entries(v)) {
      if (typeof val === "string" && /^0x[0-9a-fA-F]{40}$/.test(val)) {
        if (/contract/i.test(k)) candidates.unshift(val);
        else if (["recipient", "to_address", "to"].includes(k)) candidates.push(val);
      } else if (val && typeof val === "object") walk(val, k);
    }
  };
  walk(receipt);
  return candidates[0] || null;
}

async function deploy(label, file, stateKey, txKey) {
  if (state[stateKey]) {
    console.log(`${label}: already deployed at ${state[stateKey]}`);
    return state[stateKey];
  }
  const code = readFileSync(join(root, "contracts", file), "utf8");
  const schema = await withRetry(`${label} schema check`, () =>
    readClient.getContractSchemaForCode(code)
  );
  console.log(`${label}: schema methods:`, Object.keys(schema.methods || {}).join(", "));
  let hash = state.demo.txs[txKey];
  if (!hash) {
    hash = await withRetry(`${label} deploy submit`, async () => {
      const fees = await buyerClient.estimateTransactionFees();
      console.log(`${label}: feeValue (wei):`, fees.feeValue?.toString());
      return buyerClient.deployContract({
        code,
        args: [],
        fees: { distribution: fees.distribution, feeValue: fees.feeValue },
      });
    });
    state.demo.txs[txKey] = hash;
    save();
  }
  const receipt = await waitTx(hash, `${label} deploy`);
  if (receipt._statusName === "UNDETERMINED") throw new Error(`${label} deploy undetermined`);
  const address = findContractAddress(receipt);
  if (!address) {
    throw new Error(
      `${label}: could not find contract address in receipt ${JSON.stringify(jsonSafe(receipt)).slice(0, 2000)}`
    );
  }
  state[stateKey] = address;
  save();
  console.log(`${label}: deployed at ${address}`);
  return address;
}

async function read(address, functionName, argsArr = []) {
  return withRetry(`read ${functionName}`, () =>
    readClient.readContract({ address, functionName, args: argsArr })
  );
}

async function write(client, label, address, functionName, argsArr = [], value = 0n, txKey = null, waitUntil = "decided", maxAttempts = 1) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let hash = txKey ? state.demo.txs[txKey] : null;
    if (!hash) {
      hash = await withRetry(`${label} submit`, async () => {
        const fees = await client.estimateTransactionFeesForWrite({
          address, functionName, args: argsArr, value,
        });
        console.log(`${label}: feeValue (wei):`, fees.feeValue?.toString());
        return client.writeContract({
          address, functionName, args: argsArr, value,
          fees: { distribution: fees.distribution, feeValue: fees.feeValue },
        });
      });
      if (txKey) {
        state.demo.txs[txKey] = hash;
        save();
      }
    } else {
      console.log(`${label}: already submitted ${hash}`);
    }
    const receipt = await waitTx(hash, label, waitUntil);
    if (receipt._statusName !== "UNDETERMINED") return receipt;
    console.log(`${label}: UNDETERMINED consensus (attempt ${attempt}/${maxAttempts}); state unchanged, resubmitting`);
    if (txKey) {
      (state.demo.undeterminedTxs ||= []).push({ label, hash });
      delete state.demo.txs[txKey];
      save();
    }
  }
  throw new Error(`${label}: undetermined after ${maxAttempts} attempts`);
}

async function balance(address) {
  try {
    return await readClient.getBalance({ address });
  } catch {
    return null;
  }
}

async function main() {
  const buyerBal = await balance(buyer.address);
  console.log("buyer balance (wei):", buyerBal?.toString());
  if (buyerBal !== null && buyerBal < 300000000000000000n) {
    console.log("buyer balance low; trying sim_fundAccount faucet");
    try {
      await buyerClient.request({ method: "sim_fundAccount", params: [buyer.address, 1000000000000000000] });
      console.log("buyer balance after faucet (wei):", (await balance(buyer.address))?.toString());
    } catch (err) {
      console.log("faucet failed (continuing, studionet may be gasless):", String(err?.message || err).slice(0, 200));
    }
  }

  const rubricAddr = await deploy("RubricJudge", "rubric_judge.py", "rubricJudge", "deployRubricJudge");
  const courtAddr = await deploy("AgentWorkCourt", "agent_work_court.py", "agentWorkCourt", "deployAgentWorkCourt");
  console.log("rubric count:", String(await read(rubricAddr, "count")));
  console.log("court job_count:", String(await read(courtAddr, "job_count")));

  // Fund the ephemeral agent so it can submit evidence (gas/fees if charged).
  const agentBal = await balance(agent.address);
  console.log("agent balance (wei):", agentBal?.toString());
  if (agentBal === 0n || agentBal === null) {
    try {
      await agentClient.request({ method: "sim_fundAccount", params: [agent.address, 100000000000000000] });
      console.log("agent balance after faucet (wei):", (await balance(agent.address))?.toString());
    } catch (err) {
      console.log("agent faucet failed:", String(err?.message || err).slice(0, 200));
    }
  }

  state.demo.criteria = CRITERIA;
  state.demo.evidenceUrl = EVIDENCE_URL;
  state.demo.buyer = buyer.address;
  state.demo.agent = agent.address;
  state.demo.depositWei = DEPOSIT_WEI.toString();
  save();

  // 1. Standalone RubricJudge demo.
  if (!state.demo.rubricVerdict) {
    await write(buyerClient, "RubricJudge.submit", rubricAddr, "submit",
      [JSON.stringify(CRITERIA), EVIDENCE_URL], 0n, "rubricSubmit", "decided", 3);
    const count = await read(rubricAddr, "count");
    const verdictJson = await read(rubricAddr, "get_verdict", [BigInt(count)]);
    state.demo.rubricVerdictId = String(count);
    state.demo.rubricVerdict = JSON.parse(verdictJson);
    save();
    console.log("rubric verdict:", verdictJson);
  }

  // 2. Court E2E: post -> evidence -> judge -> finalize.
  if (!state.demo.jobId) {
    await write(buyerClient, "post_job", courtAddr, "post_job",
      ["Verify the example.com evidence page", JSON.stringify(CRITERIA)],
      DEPOSIT_WEI, "postJob");
    const jobCount = await read(courtAddr, "job_count");
    state.demo.jobId = Number(jobCount);
    save();
    console.log("jobId:", state.demo.jobId);
  }
  const jobId = BigInt(state.demo.jobId);
  console.log("job after post:", await read(courtAddr, "get_job", [jobId]));

  await write(agentClient, "submit_evidence", courtAddr, "submit_evidence",
    [jobId, EVIDENCE_URL], 0n, "submitEvidence");
  await write(buyerClient, "judge", courtAddr, "judge", [jobId], 0n, "judge", "decided", 3);
  const judged = JSON.parse(await read(courtAddr, "get_job", [jobId]));
  console.log("job after judge:", JSON.stringify(judged));
  state.demo.verdict = judged.verdict;
  save();

  await write(buyerClient, "finalize", courtAddr, "finalize", [jobId], 0n, "finalize", "finalized");
  const settled = JSON.parse(await read(courtAddr, "get_job", [jobId]));
  console.log("job after finalize:", JSON.stringify(settled));
  state.demo.verdict = settled.verdict;
  state.demo.settledJob = settled;
  state.demo.reputation = {
    buyer: JSON.parse(await read(courtAddr, "get_reputation", [buyer.address])),
    agent: JSON.parse(await read(courtAddr, "get_reputation", [agent.address])),
  };
  state.demo.balancesWei = {
    buyer: (await balance(buyer.address))?.toString() ?? null,
    agent: (await balance(agent.address))?.toString() ?? null,
    court: (await balance(courtAddr))?.toString() ?? null,
  };
  state.deployedAt = new Date().toISOString();
  save();
  console.log("DONE. deployment.json written.");
  console.log(JSON.stringify(state, null, 2));
}

main().catch((err) => {
  console.error("FAILED:", err?.stack || err);
  save();
  process.exit(1);
});
