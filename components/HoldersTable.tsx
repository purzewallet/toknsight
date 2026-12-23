"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { faBug, faCrown, faFish, faFileContract, faCircleQuestion, faShieldHalved, faShrimp, faWater } from "@fortawesome/free-solid-svg-icons";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import Icon from "./Icon";
import { formatUnits, formatUsd, pct, shortAddr } from "@/lib/format";
import type { HoldersResult, ScriptKind } from "@/lib/types";

const PAGE = 50;
type Sort = { key: "balance" | "pct"; dir: "desc" | "asc" };
type Tier = { label: string; icon: IconDefinition; color: string; holders: number; supply: bigint };

const TIERS = [
  { label: "Whale", icon: faCrown, color: "#7c3aed", threshold: 10 },
  { label: "Shark", icon: faShieldHalved, color: "#2563eb", threshold: 1 },
  { label: "Dolphin", icon: faWater, color: "#0891b2", threshold: 0.1 },
  { label: "Fish", icon: faFish, color: "#059669", threshold: 0.01 },
  { label: "Crab", icon: faBug, color: "#d97706", threshold: 0.001 },
  { label: "Shrimp", icon: faShrimp, color: "#e11d48", threshold: 0 },
] as const;

function TypeBadge({ kind, compact = false }: { kind: ScriptKind; compact?: boolean }) {
  if (kind === "p2pkh") return null;
  const contract = kind === "p2sh20" || kind === "p2sh32";
  return (
    <span className={`group relative inline-block shrink-0 align-middle ${compact ? "ml-1" : "ml-2"}`}>
      <span className={contract ? "badge-purple" : "badge-yellow"} tabIndex={0}>
        <Icon icon={contract ? faFileContract : faCircleQuestion} className="mr-1" />
        {compact ? (contract ? "Contract" : "Possible contract") : (contract ? "SMART CONTRACT / LIQUIDITY POOL" : "Possibly Contract")}
      </span>
      <span role="tooltip" className="pointer-events-none absolute left-0 top-full z-10 mt-1 hidden w-64 rounded-md bg-slate-900 p-2 text-xs font-normal text-white shadow-lg group-focus-within:block group-hover:block">
        This address is likely a Cauldron pool or other contract, not a normal wallet.
        {!contract && " Its locking script is non-standard, so it could not be classified with certainty."}
      </span>
    </span>
  );
}

export default function HoldersTable(props: {
  tokenId: string;
  decimals: number;
  symbol?: string;
  totalSupply: string;
  priceSats: number | null;
  bchUsd: number | null;
}) {
  const { tokenId, decimals, symbol, totalSupply, priceSats, bchUsd } = props;
  const [data, setData] = useState<HoldersResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>({ key: "balance", dir: "desc" });
  const [visible, setVisible] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  const total = BigInt(data?.circulating || totalSupply || "0");

  useEffect(() => {
    let alive = true;
    fetch(`/api/token/${tokenId}/holders`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        if (alive) setData(j);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [tokenId]);

  const rows = useMemo(() => {
    if (!data) return [];
    let r = data.holders.map((h, i) => ({ ...h, rank: i + 1, bal: BigInt(h.balance) }));
    const needle = q.trim().toLowerCase();
    if (needle) r = r.filter((h) => h.address.toLowerCase().includes(needle) || h.lockingHex.includes(needle));
    return sort.dir === "asc" ? [...r].reverse() : r; // balance and share share the same ordering
  }, [data, q, sort]);

  useEffect(() => setVisible(PAGE), [q, sort]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setVisible((v) => v + PAGE), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [rows.length, visible]);

  if (error) return <div className="card border-rose-200 text-sm dark:border-rose-900" role="alert">Could not load holders: {error}</div>;
  if (!data)
    return (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton h-9 w-full" />
        ))}
        <p className="muted">Reading every unspent token output on-chain — large tokens can take a few seconds.</p>
      </div>
    );

  const arrow = (k: Sort["key"]) => (sort.key === k ? (sort.dir === "desc" ? " ↓" : " ↑") : "");
  const toggle = (k: Sort["key"]) => setSort((s) => ({ key: k, dir: s.key === k && s.dir === "desc" ? "asc" : "desc" }));
  const showValue = priceSats != null;
  const analyticsRows = data.holders.map((h, i) => ({ ...h, rank: i + 1, bal: BigInt(h.balance) }));
  const sumFirst = (count: number) => analyticsRows.slice(0, count).reduce((sum, h) => sum + h.bal, 0n);
  const concentrationValue = (count: number) => Math.min(100, pct(sumFirst(count), total));
  const concentration = [
    { label: "Top 1", value: concentrationValue(1), color: "#7c3aed" },
    { label: "Top 10", value: concentrationValue(10), color: "#2563eb" },
    { label: "Top 25", value: concentrationValue(25), color: "#0891b2" },
    { label: "Top 50", value: concentrationValue(50), color: "#059669" },
    { label: "Top 100", value: concentrationValue(100), color: "#d97706" },
  ];
  const concentrationSegments = [
    { label: "Top 1", value: concentration[0].value, color: concentration[0].color },
    { label: "Top 2-10", value: concentration[1].value - concentration[0].value, color: concentration[1].color },
    { label: "Top 11-25", value: concentration[2].value - concentration[1].value, color: concentration[2].color },
    { label: "Top 26-50", value: concentration[3].value - concentration[2].value, color: concentration[3].color },
    { label: "Top 51-100", value: concentration[4].value - concentration[3].value, color: concentration[4].color },
    { label: "Outside top 100", value: Math.max(0, 100 - concentration[4].value), color: "#e2e8f0" },
  ];
  let cursor = 0;
  const donut = `conic-gradient(${concentrationSegments.map((segment) => {
    const start = cursor;
    cursor += segment.value;
    return `${segment.color} ${start}% ${cursor}%`;
  }).join(", ")})`;
  const tiers: Tier[] = TIERS.map((tier) => ({ ...tier, holders: 0, supply: 0n }));
  for (const holder of analyticsRows) {
    const share = pct(holder.bal, total);
    const tier = tiers.find((_item, index) => share >= TIERS[index].threshold) ?? tiers[tiers.length - 1];
    tier.holders += 1;
    tier.supply += holder.bal;
  }

  return (
    <div>
      <div className="mb-3 grid gap-2 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <section className="card" aria-labelledby="holder-concentration-title">
          <h2 id="holder-concentration-title" className="font-semibold">Holder concentration</h2>
          <div className="mt-3 flex items-center gap-4">
            <div
              className="grid h-28 w-28 shrink-0 place-items-center rounded-full"
              style={{ background: donut }}
              role="img"
              aria-label={`Top 10 holders control ${concentration[1].value.toFixed(2)} percent of supply`}
            >
              <div className="grid h-20 w-20 place-items-center rounded-full bg-white text-center dark:bg-slate-900">
                <div>
                  <div className="text-lg font-semibold tabular-nums">{concentration[1].value.toFixed(2)}%</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Top 10</div>
                </div>
              </div>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              {concentrationSegments.slice(0, -1).map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-2 text-xs" title={`${item.label}: ${item.value.toFixed(2)}%`}>
                  <span className="flex items-center gap-1.5 truncate text-slate-600 dark:text-slate-300">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                    {item.label}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">{item.value.toFixed(2)}%</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="card overflow-hidden p-0" aria-labelledby="tier-distribution-title">
          <h2 id="tier-distribution-title" className="px-3 py-2 font-semibold">Holder tiers</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-violet-50/70 text-slate-500 dark:bg-violet-950/30 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Tier</th>
                  <th className="px-3 py-2 text-right font-medium">Holders</th>
                  <th className="px-3 py-2 text-right font-medium">% holders</th>
                  <th className="px-3 py-2 text-right font-medium">% supply</th>
                </tr>
              </thead>
              <tbody>
                {tiers.map((tier) => (
                  <tr key={tier.label} className="tr">
                    <td className="px-3 py-2 font-medium"><span className="mr-2 inline-block" style={{ color: tier.color }}><Icon icon={tier.icon} /></span>{tier.label}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{tier.holders.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{analyticsRows.length ? ((tier.holders / analyticsRows.length) * 100).toFixed(2) : "0.00"}%</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(tier.supply, total).toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by address" aria-label="Filter holders by address" className="input w-full sm:w-80" spellCheck={false} />
        <p className="muted">
          {data.holders.length.toLocaleString()} holders · {data.utxoCount.toLocaleString()} UTXOs
          {q && ` · ${rows.length.toLocaleString()} match`}
        </p>
      </div>
      {data.truncated && <p className="badge-yellow mb-3">Holder list truncated: this token has more UTXOs than the safety limit (80,000).</p>}
      {data.holders.length === 0 ? (
        <div className="card muted">No unspent fungible token outputs exist for this token.</div>
      ) : (
        <>
          <div className="card divide-y divide-slate-100 p-0 dark:divide-slate-800 sm:hidden">
            {rows.slice(0, visible).map((h) => {
              return (
                <div key={h.lockingHex} className="flex min-h-11 items-center gap-1 px-2 text-[11px]">
                  <span className="w-6 shrink-0 text-slate-500 dark:text-slate-400">#{h.rank}</span>
                  {h.address ? (
                    <Link href={`/address/${h.address}`} className="link min-w-0 truncate font-mono" title={h.address}>{shortAddr(h.address)}</Link>
                  ) : (
                    <span className="min-w-0 flex-1 truncate font-mono" title={h.lockingHex}>script:{h.lockingHex.slice(0, 14)}…</span>
                  )}
                  {h.address && <TypeBadge kind={h.kind} compact />}
                  <span className="max-w-[38%] shrink-0 truncate text-right font-medium tabular-nums" title={`${formatUnits(h.balance, decimals)} ${symbol ?? ""}`}>
                    {formatUnits(h.balance, decimals, 2)} {symbol}
                  </span>
                  <span className="w-12 shrink-0 text-right tabular-nums text-slate-500 dark:text-slate-400">{pct(h.bal, total).toFixed(2)}%</span>
                </div>
              );
            })}
            {rows.length === 0 && <div className="card muted">No holder matches “{q}”.</div>}
          </div>
          <div className="hidden overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 sm:block">
            <table className="w-full min-w-[680px]">
              <thead>
                <tr>
                  <th className="th">Rank</th>
                  <th className="th">Address</th>
                  <th className="th text-right">
                    <button onClick={() => toggle("balance")} className="hover:underline">Balance{arrow("balance")}</button>
                  </th>
                  <th className="th text-right">
                    <button onClick={() => toggle("pct")} className="hover:underline">% of supply{arrow("pct")}</button>
                  </th>
                  {showValue && <th className="th text-right">Value (BCH)</th>}
                  {showValue && bchUsd != null && <th className="th text-right">Value (USD)</th>}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, visible).map((h) => {
                  const whole = Number(h.bal) / 10 ** decimals;
                  const bch = showValue ? (whole * priceSats!) / 1e8 : 0;
                  return (
                    <tr key={h.lockingHex} className="tr">
                      <td className="td">{h.rank}</td>
                      <td className="td">
                        {h.address ? (
                          <Link href={`/address/${h.address}`} className="link font-mono text-[13px]" title={h.address}>{shortAddr(h.address)}</Link>
                        ) : (
                          <span className="font-mono text-[13px]" title={h.lockingHex}>script:{h.lockingHex.slice(0, 14)}…</span>
                        )}
                        <TypeBadge kind={h.kind} />
                      </td>
                      <td className="td text-right tabular-nums">{formatUnits(h.balance, decimals, 4)} {symbol}</td>
                      <td className="td text-right tabular-nums">{pct(h.bal, total).toFixed(3)}%</td>
                      {showValue && <td className="td text-right tabular-nums">{bch.toFixed(4)}</td>}
                      {showValue && bchUsd != null && <td className="td text-right tabular-nums">{formatUsd(bch * bchUsd)}</td>}
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr><td colSpan={6} className="td muted">No holder matches “{q}”.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
      {visible < rows.length && (
        <div ref={sentinel} className="py-4 text-center">
          <button className="btn-ghost" onClick={() => setVisible((v) => v + PAGE)}>Load more ({rows.length - visible} left)</button>
        </div>
      )}
    </div>
  );
}
