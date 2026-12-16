import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
const c = createClient({chain: studionet});
const tx = await c.getTransaction({hash: process.argv[2]});
const pick = {status:tx.status,statusName:tx.statusName,result:tx.result,resultName:tx.resultName,txExecutionResultName:tx.txExecutionResultName,consensus_data:tx.consensus_data,lastRound:tx.lastRound,messages:tx.messages};
console.log(JSON.stringify(pick,(k,v)=>typeof v==="bigint"?v.toString():v,2).slice(0,14000));
