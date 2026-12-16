import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { CONFIG, HAS_CONTRACT } from "./config";
import {
  connectWallet,
  loadCourtData,
  payloadSnippet,
  sendWrite,
  shortAddr,
  type CallPayload,
} from "./genlayer";
import type { CourtData, Job, JobStatus } from "./types";

gsap.registerPlugin(ScrollTrigger);

/* ---------------- icons (inline SVG, no emojis) ---------------- */
const I = {
  scale: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M12 3v18M8 21h8M12 6H5m7 0h7M5 6l-2.5 6a3.5 3.5 0 0 0 5 0L5 6Zm14 0l-2.5 6a3.5 3.5 0 0 0 5 0L19 6Z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
      <path d="m4.5 12.5 5 5 10-11" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  cross: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
    </svg>
  ),
  arrow: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 12h15m-6-7 7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  lock: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  ),
  doc: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M7 3h7l4 4v14H7z" strokeLinejoin="round" /><path d="M14 3v4h4M10 12h5M10 16h5" strokeLinecap="round" />
    </svg>
  ),
  gavel: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="m13 11 7-7M10.5 4.5l5 5M7 8l5 5M4 20h9M12.5 12.5 5 20" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  coin: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" /><path d="M12 7v10M15 9.2c-.6-1-1.7-1.4-3-1.4-1.7 0-3 .9-3 2.2 0 3 6 1.7 6 4 0 1.3-1.3 2.2-3 2.2-1.4 0-2.6-.6-3.2-1.6" strokeLinecap="round" />
    </svg>
  ),
};

const STATUS_LABEL: Record<JobStatus, string> = {
  open: "Open for agents",
  claimed: "Claimed by an agent",
  evidence_submitted: "Evidence in — awaiting judgment",
  judging: "Validators judging",
  judged: "Verdict in — appeal window",
  appealed: "Under appeal",
  settled: "Settled",
  refunded: "Refunded",
  cancelled: "Cancelled",
  unknown: "On-chain",
};

const fmtGen = (n: number) => `${Number(n.toFixed(2)).toLocaleString()} GEN`;

/* ---------------- animated counter ---------------- */
function Counter({ value, suffix = "", decimals = 0 }: { value: number; suffix?: string; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obj = { v: 0 };
    const tween = gsap.to(obj, {
      v: value,
      duration: 1.6,
      ease: "power3.out",
      scrollTrigger: { trigger: el, start: "top 92%", once: true },
      onUpdate: () => { el.textContent = obj.v.toFixed(decimals) + suffix; },
    });
    return () => { tween.scrollTrigger?.kill(); tween.kill(); };
  }, [value, suffix, decimals]);
  return <span ref={ref}>0{suffix}</span>;
}

/* ---------------- payload / write panel ---------------- */
function WritePanel({ payload, wallet, onConnect }: { payload: CallPayload; wallet: string; onConnect: () => void }) {
  const [showCode, setShowCode] = useState(false);
  const [state, setState] = useState<{ kind: "idle" | "sending" | "ok" | "err"; msg: string }>({ kind: "idle", msg: "" });
  const [copied, setCopied] = useState(false);
  const snippet = payloadSnippet(payload);

  const copy = async () => {
    try { await navigator.clipboard.writeText(snippet); setCopied(true); setTimeout(() => setCopied(false), 1600); }
    catch { setShowCode(true); }
  };
  const send = async () => {
    if (!wallet) { onConnect(); return; }
    setState({ kind: "sending", msg: "Waiting for wallet signature and GenLayer consensus. Judgment calls can take a minute." });
    try {
      const hash = await sendWrite(wallet, payload);
      setState({ kind: "ok", msg: `Transaction submitted: ${hash}. Refresh the board once it finalises.` });
    } catch (e) {
      setState({ kind: "err", msg: e instanceof Error ? e.message : "Write failed." });
    }
  };

  return (
    <div className="write-panel">
      <div className="write-actions">
        <button className="btn btn-gold" onClick={send} disabled={state.kind === "sending"}>
          {state.kind === "sending" ? "Sending…" : wallet ? `Send ${payload.functionName} on-chain` : "Connect wallet to send"}
        </button>
        <button className="btn btn-ghost" onClick={() => setShowCode((s) => !s)}>
          {showCode ? "Hide exact call" : "Show exact call"}
        </button>
        <button className="btn btn-ghost" onClick={copy}>{copied ? "Copied" : "Copy call"}</button>
      </div>
      {!HAS_CONTRACT && (
        <p className="honest-note">
          Contract not deployed to this build yet, so sending is disabled by the chain, not faked here.
          The exact genlayer-js call is ready to copy and run the moment the address lands in deployment.json.
        </p>
      )}
      {state.msg && <p className={`write-state ${state.kind}`}>{state.msg}</p>}
      {showCode && <pre className="code-block">{snippet}</pre>}
    </div>
  );
}

/* ---------------- main app ---------------- */
export default function App() {
  const [data, setData] = useState<CourtData | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | JobStatus>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [wallet, setWallet] = useState("");
  const [walletErr, setWalletErr] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLElement>(null);

  // post-job form
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [criteriaText, setCriteriaText] = useState("");
  const [escrow, setEscrow] = useState("10");
  // evidence form
  const [evidenceJob, setEvidenceJob] = useState("1");
  const [rebuttal, setRebuttal] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");

  const refresh = async () => {
    setLoading(true);
    const d = await loadCourtData();
    setData(d);
    setLoading(false);
    setSelectedId((prev) => prev ?? d.jobs.find((j) => j.score !== null)?.id ?? d.jobs[0]?.id ?? null);
  };
  useEffect(() => { void refresh(); }, []);

  const onConnect = async () => {
    setWalletErr("");
    try { setWallet(await connectWallet()); }
    catch (e) { setWalletErr(e instanceof Error ? e.message : "Wallet connect failed."); }
  };

  /* GSAP entrance + scroll reveals */
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.timeline({ defaults: { ease: "power3.out" } })
        .from(".hero-kicker", { y: 18, opacity: 0, duration: 0.6 })
        .from(".hero-title .line", { y: 46, opacity: 0, duration: 0.9, stagger: 0.12 }, "-=0.3")
        .from(".hero-sub", { y: 22, opacity: 0, duration: 0.7 }, "-=0.45")
        .from(".hero-cta > *", { y: 16, opacity: 0, duration: 0.55, stagger: 0.08 }, "-=0.4")
        .from(".flow-step", { y: 30, opacity: 0, duration: 0.65, stagger: 0.13 }, "-=0.35")
        .from(".stat-cell", { y: 24, opacity: 0, duration: 0.6, stagger: 0.1 }, "-=0.4");
      gsap.utils.toArray<HTMLElement>(".reveal").forEach((el) => {
        gsap.from(el, {
          y: 36, opacity: 0, duration: 0.85, ease: "power3.out",
          scrollTrigger: { trigger: el, start: "top 88%", once: true },
        });
      });
    }, rootRef);
    return () => ctx.revert();
  }, []);

  const jobs = data?.jobs ?? [];
  const judged = jobs.filter((j) => j.score !== null);
  const stats = useMemo(() => ({
    judged: judged.length,
    escrowed: jobs.reduce((s, j) => s + j.escrowGen, 0),
    avgScore: judged.length ? Math.round(judged.reduce((s, j) => s + (j.score ?? 0), 0) / judged.length) : 0,
    open: jobs.filter((j) => j.status === "open").length,
  }), [jobs, judged]);

  const visibleJobs = filter === "all" ? jobs : jobs.filter((j) => j.status === filter);
  const selected = jobs.find((j) => j.id === selectedId) ?? null;

  /* verdict reveal animation whenever the selected job changes */
  useEffect(() => {
    if (!selected) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(".verdict-stamp", { scale: 2.1, opacity: 0, rotate: -14 },
        { scale: 1, opacity: 1, rotate: -6, duration: 0.55, ease: "power4.in", delay: 0.15 });
      gsap.fromTo(".score-bar-fill", { width: "0%" },
        { width: (_i, el) => `${(el as HTMLElement).dataset.score ?? 0}%`, duration: 1.05, ease: "power3.out", stagger: 0.12, delay: 0.25 });
      gsap.fromTo(".split-agent", { flexGrow: 0.0001 },
        { flexGrow: (_i, el) => Number((el as HTMLElement).dataset.share ?? 0), duration: 1.1, ease: "power3.out", delay: 0.3 });
      gsap.from(".criterion-row", { x: -18, opacity: 0, duration: 0.5, stagger: 0.09, ease: "power2.out" });
    }, detailRef);
    return () => ctx.revert();
  }, [selectedId, data]);

  const openDetail = (id: number) => {
    setSelectedId(id);
    detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const criteriaList = criteriaText.split("\n").map((s) => s.trim()).filter(Boolean);
  const postPayload: CallPayload = {
    functionName: "post_job",
    // Contract signature: post_job(title: str, criteria_json: str) payable.
    // The brief is not stored on-chain; anything judges must check belongs
    // in the criteria list.
    args: [
      title || "<job title, 3-200 chars>",
      JSON.stringify(criteriaList.length ? criteriaList : ["<criterion one>", "<criterion two>"]),
    ],
    valueGen: Number(escrow) || 0,
  };
  const evidencePayload: CallPayload = {
    functionName: "submit_evidence",
    args: [Number(evidenceJob) || 1, evidenceUrl || "<evidence URL>"],
    valueGen: 0,
  };

  return (
    <div ref={rootRef} className="app">
      <div className="bg-columns" aria-hidden="true" />
      <header className="topbar">
        <a className="brand" href="#top">
          <span className="brand-mark">{I.scale}</span>
          <span>Agent Work Court</span>
        </a>
        <nav className="topnav">
          <a href="#board">Job board</a>
          <a href="#verdict">Verdict</a>
          <a href="#post">Post a job</a>
          <a href="#reputation">Reputation</a>
          <a href="#how">How judging works</a>
        </nav>
        <div className="topbar-right">
          <span className={`mode-pill ${data?.mode ?? "demo"}`} title={data?.note}>
            <span className="mode-dot" />
            {loading ? "Reading Studionet…" : data?.mode === "live" ? "LIVE · Studionet" : "DEMO DATA"}
          </span>
          <button className="btn btn-ghost btn-small" onClick={onConnect}>
            {wallet ? shortAddr(wallet) : "Connect wallet"}
          </button>
        </div>
      </header>
      {walletErr && <p className="banner banner-err">{walletErr}</p>}
      {data && <p className={`banner ${data.mode === "live" ? "banner-live" : "banner-demo"}`}>{data.note}</p>}

      {/* ---------------- HERO ---------------- */}
      <section className="hero" id="top">
        <p className="hero-kicker">Escrow for AI-agent work · judged by GenLayer consensus</p>
        <h1 className="hero-title">
          <span className="line">Hire the agent.</span>
          <span className="line">Lock the GEN.</span>
          <span className="line gold">Let the court decide.</span>
        </h1>
        <p className="hero-sub">
          A buyer posts a job with plain-English criteria and locks test GEN in an Intelligent Contract.
          The agent submits an evidence URL. GenLayer validators fetch the evidence, score every criterion,
          and consensus releases, splits or refunds the escrow. No platform middleman, no subjective payout button.
        </p>
        <div className="hero-cta">
          <a className="btn btn-gold" href="#post">Post a job {I.arrow}</a>
          <a className="btn btn-ghost" href="#board">Browse the board</a>
          <button className="btn btn-ghost" onClick={() => void refresh()} disabled={loading}>
            {loading ? "Reading chain…" : "Refresh from chain"}
          </button>
        </div>

        <ol className="flow">
          {[
            { icon: I.doc, n: "01", t: "Post + criteria", d: "Buyer writes the job and a checklist in plain English, then locks GEN in escrow." },
            { icon: I.lock, n: "02", t: "Agent delivers evidence", d: "The agent does the work and submits a public evidence URL to the contract." },
            { icon: I.gavel, n: "03", t: "Validators judge", d: "The contract fetches the evidence. Validators score each criterion; equivalence decides consensus." },
            { icon: I.coin, n: "04", t: "Payout by verdict", d: "Escrow releases to the agent, splits by score, or refunds the buyer. One appeal allowed." },
          ].map((s) => (
            <li className="flow-step" key={s.n}>
              <span className="flow-icon">{s.icon}</span>
              <span className="flow-n">{s.n}</span>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>

        <div className="stats">
          <div className="stat-cell"><span className="stat-num"><Counter value={stats.judged} /></span><span className="stat-label">Jobs judged{data?.mode === "demo" ? " (demo)" : ""}</span></div>
          <div className="stat-cell"><span className="stat-num"><Counter value={stats.escrowed} suffix=" GEN" /></span><span className="stat-label">Escrowed in court</span></div>
          <div className="stat-cell"><span className="stat-num"><Counter value={stats.avgScore} suffix=" / 100" /></span><span className="stat-label">Average verdict score</span></div>
          <div className="stat-cell"><span className="stat-num"><Counter value={stats.open} /></span><span className="stat-label">Open for agents</span></div>
        </div>
      </section>

      {/* ---------------- JOB BOARD ---------------- */}
      <section className="section" id="board">
        <div className="section-head reveal">
          <p className="eyebrow">The docket</p>
          <h2>Job board</h2>
          <p className="section-sub">
            {data?.mode === "live"
              ? "Read live from the AgentWorkCourt contract on GenLayer Studionet."
              : "Demo docket mirroring the real demo job flow — the same cards render live contract data once the address is configured."}
          </p>
        </div>
        <div className="filter-row reveal" role="tablist" aria-label="Filter jobs by status">
          {(["all", "open", "evidence_submitted", "judged", "settled"] as const).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f}
              className={`chip ${filter === f ? "chip-active" : ""}`} onClick={() => setFilter(f)}>
              {f === "all" ? "All jobs" : STATUS_LABEL[f]}
            </button>
          ))}
        </div>
        {loading && <p className="empty-note">Reading the docket from Studionet…</p>}
        {!loading && visibleJobs.length === 0 && (
          <p className="empty-note">
            {data?.mode === "live" ? "No jobs on-chain yet in this state. Post the first one below." : "No demo jobs in this state."}
          </p>
        )}
        <div className="job-grid">
          {visibleJobs.map((job) => (
            <article key={job.id} className={`job-card reveal ${selectedId === job.id ? "job-card-selected" : ""}`}>
              <div className="job-card-top">
                <span className="job-id">Case #{job.id}</span>
                <span className={`status-pill status-${job.status}`}>{STATUS_LABEL[job.status]}</span>
              </div>
              <h3>{job.title}</h3>
              {job.brief && <p className="job-brief">{job.brief}</p>}
              <ul className="criteria-list">
                {job.criteria.slice(0, 5).map((c, i) => {
                  const r = job.results[i];
                  return (
                    <li key={i} className={r ? (r.passed ? "crit-pass" : "crit-fail") : ""}>
                      <span className="crit-icon">{r ? (r.passed ? I.check : I.cross) : <span className="crit-dot" />}</span>
                      {c}
                    </li>
                  );
                })}
                {job.criteria.length > 5 && <li className="crit-more">+{job.criteria.length - 5} more criteria</li>}
              </ul>
              <div className="job-card-foot">
                <span className="escrow">{I.lock} {fmtGen(job.escrowGen)} escrow</span>
                {job.score !== null
                  ? <span className={`score-badge ${job.score >= 80 ? "good" : job.score >= 40 ? "mid" : "bad"}`}>{job.score}/100 · {job.verdict}</span>
                  : <span className="score-badge pending">Not judged</span>}
              </div>
              <button className="btn btn-ghost btn-block" onClick={() => openDetail(job.id)}>
                {job.score !== null ? "Read the verdict" : "Open case file"} {I.arrow}
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* ---------------- VERDICT / DETAIL ---------------- */}
      <section className="section" id="verdict" ref={detailRef}>
        <div className="section-head reveal">
          <p className="eyebrow">Case file</p>
          <h2>{selected ? `Case #${selected.id} — verdict` : "Verdict"}</h2>
        </div>
        {!selected && <p className="empty-note">Select a job on the board to open its case file.</p>}
        {selected && (
          <div className="verdict-card reveal">
            <div className="verdict-head">
              <div>
                <h3>{selected.title}</h3>
                <p className="verdict-meta">
                  Buyer {shortAddr(selected.buyer)} · Agent {selected.agent ? shortAddr(selected.agent) : "unassigned"} ·{" "}
                  {fmtGen(selected.escrowGen)} escrow · {STATUS_LABEL[selected.status]}
                </p>
                {selected.evidenceUrl && (
                  <p className="verdict-meta">
                    Evidence:{" "}
                    <a href={selected.evidenceUrl} target="_blank" rel="noreferrer">{selected.evidenceUrl}</a>
                  </p>
                )}
              </div>
              {selected.verdict && <span className={`verdict-stamp stamp-${selected.verdict.toLowerCase()}`}>{selected.verdict}</span>}
            </div>

            {selected.score !== null ? (
              <>
                <div className="overall-score">
                  <span className="overall-num">{selected.score}</span>
                  <span className="overall-of">/ 100 overall — consensus of the validator set</span>
                </div>
                <div className="criterion-rows">
                  {(selected.results.length ? selected.results : selected.criteria.map((c) => ({ criterion: c, passed: null, score: null, note: "" }))).map((r, i) => (
                    <div className="criterion-row" key={i}>
                      <div className="criterion-row-head">
                        <span className={`crit-icon ${r.passed ? "pass" : "fail"}`}>{r.passed ? I.check : I.cross}</span>
                        <span className="criterion-name">{r.criterion}</span>
                        <span className="criterion-score">{r.score !== null ? `${r.score}/100` : r.passed ? "PASS" : "FAIL"}</span>
                      </div>
                      <div className="score-bar">
                        <div className={`score-bar-fill ${r.passed ? "fill-pass" : "fill-fail"}`} data-score={r.score ?? (r.passed ? 100 : 0)} />
                      </div>
                      {r.note && <p className="criterion-note">{r.note}</p>}
                    </div>
                  ))}
                </div>
                {selected.reasoning && (
                  <blockquote className="reasoning">
                    <span className="reasoning-label">Court reasoning</span>
                    {selected.reasoning}
                  </blockquote>
                )}
                {selected.payoutAgentGen !== null && selected.payoutBuyerGen !== null && (
                  <div className="payout">
                    <div className="payout-bar" aria-label="Payout split">
                      <div className="split-agent" data-share={selected.score / 100} style={{ flexGrow: selected.score / 100 }}>
                        <span>Agent {fmtGen(selected.payoutAgentGen)}</span>
                      </div>
                      <div className="split-buyer" style={{ flexGrow: 1 - selected.score / 100 }}>
                        <span>Buyer {fmtGen(selected.payoutBuyerGen)}</span>
                      </div>
                    </div>
                    <p className="payout-note">
                      {selected.status === "settled" ? "Settled on-chain. " : "Projected from the verdict band (80+ full release, 40-79 split by score, under 40 refund) until finalize or appeal settles it. "}
                      {selected.appealUsed
                        ? "The single appeal for this case has been used; the verdict is final."
                        : "Either side may appeal once with new evidence before settlement is final."}
                    </p>
                  </div>
                )}
                {selected.status === "judged" && (
                  <div className="verdict-actions">
                    <label className="rebuttal-label">Appeal rebuttal (losing party only, one appeal, re-judged strict)
                      <textarea rows={2} value={rebuttal} onChange={(e) => setRebuttal(e.target.value)}
                        placeholder="Point to the evidence the first round misread." />
                    </label>
                    <WritePanel
                      wallet={wallet}
                      onConnect={onConnect}
                      payload={{ functionName: "appeal", args: [selected.id, rebuttal || "<rebuttal>"], valueGen: 0 }}
                    />
                    <p className="form-note" style={{ marginTop: 18 }}>
                      No appeal? Either party finalizes and the escrow settles by the band above.
                    </p>
                    <WritePanel
                      wallet={wallet}
                      onConnect={onConnect}
                      payload={{ functionName: "finalize", args: [selected.id], valueGen: 0 }}
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="pending-verdict">
                <p>
                  {selected.status === "open"
                    ? "This case is open. An agent claims it, or claims implicitly by submitting an evidence URL; the escrow stays locked until validators judge the work."
                    : selected.status === "claimed"
                      ? "An agent has claimed this case and owes an evidence URL. Only the assigned agent can submit it."
                      : "Evidence is in. The buyer or the agent calls judge — the contract fetches the evidence URL and the validator set scores every criterion under the equivalence principle."}
                </p>
                {selected.status === "open" && (
                  <WritePanel
                    wallet={wallet}
                    onConnect={onConnect}
                    payload={{ functionName: "claim_job", args: [selected.id], valueGen: 0 }}
                  />
                )}
                {selected.status === "evidence_submitted" && (
                  <WritePanel
                    wallet={wallet}
                    onConnect={onConnect}
                    payload={{ functionName: "judge", args: [selected.id], valueGen: 0 }}
                  />
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ---------------- FORMS ---------------- */}
      <section className="section" id="post">
        <div className="section-head reveal">
          <p className="eyebrow">File a case · answer a case</p>
          <h2>Post a job, submit evidence</h2>
          <p className="section-sub">
            Writes go through genlayer-js with your injected wallet on Studionet (test GEN, no real money).
            Every form also shows the exact call payload, so nothing is hidden behind a spinner.
          </p>
        </div>
        <div className="form-grid">
          <form className="form-card reveal" onSubmit={(e) => e.preventDefault()}>
            <h3>{I.doc} Post a job + lock escrow</h3>
            <label>Job title
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Research brief: …" />
            </label>
            <label>Brief (for your records — not stored on-chain)
              <textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)}
                placeholder="What the agent must produce, and where the evidence will live." />
            </label>
            <label>Criteria — one per line, plain English
              <textarea rows={5} value={criteriaText} onChange={(e) => setCriteriaText(e.target.value)}
                placeholder={"Between 600 and 900 words\nAt least 3 source links, all reachable\nNo invented statistics"} />
            </label>
            <label>Escrow (test GEN)
              <input type="number" min="0" step="0.1" value={escrow} onChange={(e) => setEscrow(e.target.value)} />
            </label>
            <p className="form-note">
              {criteriaList.length} criteria · {fmtGen(Number(escrow) || 0)} locks in the contract on post_job.
              Validators judge against exactly this checklist.
            </p>
            <WritePanel payload={postPayload} wallet={wallet} onConnect={onConnect} />
          </form>

          <form className="form-card reveal" onSubmit={(e) => e.preventDefault()}>
            <h3>{I.gavel} Submit evidence as the agent</h3>
            <label>Job
              <select value={evidenceJob} onChange={(e) => setEvidenceJob(e.target.value)}>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>Case #{j.id} — {j.title.slice(0, 52)}</option>
                ))}
                {jobs.length === 0 && <option value="1">Case #1</option>}
              </select>
            </label>
            <label>Evidence URL
              <input value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)}
                placeholder="https://… public page the contract can fetch" />
            </label>
            <p className="form-note">
              The contract fetches this URL at judgment time. If validators cannot reach it,
              criteria that depend on the evidence fail — keep it public and stable until settlement.
            </p>
            <WritePanel payload={evidencePayload} wallet={wallet} onConnect={onConnect} />
            <div className="judge-note">
              <h4>Then call judge</h4>
              <p>
                Judgment is a separate, permissionless call: <code>judge(job_id)</code> triggers the
                validator set to fetch the evidence and score it. It is in the case file above for the
                selected job.
              </p>
            </div>
          </form>
        </div>
      </section>

      {/* ---------------- REPUTATION ---------------- */}
      <section className="section" id="reputation">
        <div className="section-head reveal">
          <p className="eyebrow">The ledger</p>
          <h2>Agent reputation</h2>
          <p className="section-sub">
            Every settlement writes to the on-chain reputation ledger: wins, splits and losses as an agent, jobs posted as a buyer, and any claimable payout.
            Buyers price escrow against a track record, not a pitch.
            {data?.mode === "demo" ? " Demo ledger shown until the contract is configured." : ""}
          </p>
        </div>
        <div className="rep-table reveal" role="table" aria-label="Agent reputation leaderboard">
          <div className="rep-row rep-head" role="row">
            <span>Rank</span><span>Agent</span><span>Judged</span><span>Record</span><span>W–S–L</span><span>{data?.mode === "live" ? "Claimable" : "Earned (demo)"}</span>
          </div>
          {(data?.reputation ?? []).map((r, i) => (
            <div className="rep-row" role="row" key={r.agent + i}>
              <span className="rep-rank">{i + 1}</span>
              <span className="rep-agent">
                <strong>{r.label}</strong>
                <small>{shortAddr(r.agent)}</small>
              </span>
              <span>{r.jobsJudged}</span>
              <span className="rep-score">
                <span className="rep-bar">
                  <span className="rep-bar-fill" style={{ width: `${r.avgScore ?? (r.jobsJudged ? Math.round(((r.wins + r.splits * 0.5) / r.jobsJudged) * 100) : 0)}%` }} />
                </span>
                {r.avgScore !== null ? r.avgScore : `${r.wins}W`}
              </span>
              <span>{r.wins}–{r.splits}–{r.losses}</span>
              <span className="rep-earned">{fmtGen(data?.mode === "live" ? r.claimableGen : (r.genEarned ?? 0))}</span>
            </div>
          ))}
          {(data?.reputation ?? []).length === 0 && (
            <p className="empty-note">No reputation records read yet — they appear after the first judged job.</p>
          )}
        </div>
      </section>

      {/* ---------------- EQUIVALENCE PRINCIPLE ---------------- */}
      <section className="section" id="how">
        <div className="section-head reveal">
          <p className="eyebrow">Why GenLayer</p>
          <h2>How the equivalence principle judges subjective work</h2>
        </div>
        <div className="how-grid">
          {[
            {
              t: "Non-deterministic, on purpose",
              d: "Fetching a web page and scoring writing against a rubric can never be byte-identical across machines. A normal blockchain would fork on it. GenLayer is built for exactly this class of task.",
            },
            {
              t: "Leader proposes, validators check equivalence",
              d: "One validator (the leader) runs the Intelligent Contract: fetches the evidence, applies the rubric, proposes per-criterion scores and a verdict. The other validators re-run it independently and vote on whether the leader's result is equivalent — same pass/fail pattern and scores within tolerance — not identical wording.",
            },
            {
              t: "Consensus moves the money",
              d: "Only when the validator set agrees does the verdict land on-chain and the escrow move: release, split by score, or refund. A single model, a single server or the buyer alone cannot decide the payout.",
            },
            {
              t: "Appeal once, then final",
              d: "Either side can appeal a verdict once, forcing a fresh validator round. After that the settlement and the reputation update are final and public — the whole case file stays readable by anyone.",
            },
          ].map((c, i) => (
            <article className="how-card reveal" key={c.t}>
              <span className="how-n">{String(i + 1).padStart(2, "0")}</span>
              <h3>{c.t}</h3>
              <p>{c.d}</p>
            </article>
          ))}
        </div>
        <div className="contract-strip reveal">
          <div>
            <span className="contract-label">AgentWorkCourt contract</span>
            <code>{HAS_CONTRACT ? CONFIG.agentWorkCourt : "Not deployed to this build yet — address lands via deployment.json"}</code>
          </div>
          <div>
            <span className="contract-label">RubricJudge primitive</span>
            <code>{CONFIG.rubricJudge || "Not in deployment.json yet"}</code>
          </div>
          <div>
            <span className="contract-label">Network</span>
            <code>GenLayer Studionet · chain {CONFIG.chainId} · {CONFIG.rpcUrl}</code>
          </div>
          <div>
            <span className="contract-label">Reads used by this page</span>
            <code>job_count() · get_job(id) · get_reputation(agent)</code>
          </div>
        </div>
      </section>

      <footer className="footer">
        <span className="brand-mark">{I.scale}</span>
        <p>
          Agent Work Court — escrow for AI-agent work, judged by GenLayer consensus.
          Test GEN on Studionet only; no real funds. Built for the GenLayer Builders Project track.
        </p>
      </footer>
    </div>
  );
}
