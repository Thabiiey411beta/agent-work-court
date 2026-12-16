// Read-only verification of the deployed contracts and demo state.
import { readFileSync } from "node:fs";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
const d = JSON.parse(readFileSync(new URL("../deployment.json", import.meta.url), "utf8"));
const c = createClient({ chain: studionet });
const read = (address, functionName, args = []) => c.readContract({ address, functionName, args });
console.log("rubricJudge", d.rubricJudge, "count", String(await read(d.rubricJudge, "count")));
console.log("verdict1", await read(d.rubricJudge, "get_verdict", [1n]));
console.log("agentWorkCourt", d.agentWorkCourt, "job_count", String(await read(d.agentWorkCourt, "job_count")));
console.log("job1", await read(d.agentWorkCourt, "get_job", [BigInt(d.demo.jobId)]));
console.log("rep buyer", await read(d.agentWorkCourt, "get_reputation", [d.demo.buyer]));
console.log("rep agent", await read(d.agentWorkCourt, "get_reputation", [d.demo.agent]));
for (const [label, addr] of [["buyer", d.demo.buyer], ["agent", d.demo.agent], ["court", d.agentWorkCourt]]) {
  console.log("balance", label, (await c.getBalance({ address: addr })).toString());
}
try {
  console.log("finalize triggered txs", await c.getTriggeredTransactionIds({ hash: d.demo.txs.finalize }));
} catch (e) { console.log("triggered tx lookup:", String(e.message || e).slice(0, 200)); }
