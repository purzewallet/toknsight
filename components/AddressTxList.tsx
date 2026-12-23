"use client";
import Link from "next/link";
import { useState } from "react";
import { formatBch, shortHash } from "@/lib/format";
import { faArrowDown, faArrowUp, faHammer, faRotate } from "@fortawesome/free-solid-svg-icons";
import Icon from "./Icon";
import type { AddrTx } from "@/lib/types";

const badge: Record<AddrTx["type"], string> = {
  received: "badge-green",
  "token receive": "badge-green",
  sent: "badge-red",
  "token send": "badge-red",
  "token mint": "badge-purple",
  self: "badge-slate",
};

const typeIcon = { received: faArrowDown, "token receive": faArrowDown, sent: faArrowUp, "token send": faArrowUp, "token mint": faHammer, self: faRotate };

export default function AddressTxList(props: {
  address: string;
  initial: AddrTx[];
  initialCursor: number | null;
  total: number;
  tokenNames: Record<string, { symbol?: string; decimals: number } | undefined>;
}) {
  const [txs, setTxs] = useState(props.initial);
  const [cursor, setCursor] = useState(props.initialCursor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function more(limit: number, all = false) {
    if (cursor == null) return;
    setBusy(true);
    setError(null);
    try {
      let cur: number | null = cursor;
      while (cur != null) {
        const r: Response = await fetch(`/api/address/${encodeURIComponent(props.address)}/txs?cursor=${cur}&limit=${limit}`);
        const j: { txs: AddrTx[]; nextCursor: number | null; error?: string } = await r.json();
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        cur = j.nextCursor;
        setTxs((t) => [...t, ...j.txs]);
        setCursor(cur);
        if (!all) break;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (txs.length === 0) return <div className="card muted">No transactions found for this address.</div>;

  return (
    <div>
      <ul className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
        {txs.map((t) => (
          <li key={t.txid}>
            <Link href={`/tx/${t.txid}`} className="flex min-h-11 items-center gap-1.5 px-2 py-1 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 sm:gap-3 sm:px-3 sm:py-2 sm:text-sm">
              <span className={`${badge[t.type]} shrink-0 px-1.5 py-0.5 text-[10px] sm:text-xs`}><Icon icon={typeIcon[t.type]} className="mr-1" />{t.type}</span>
              <span className="link min-w-0 flex-1 truncate font-mono">{shortHash(t.txid, 5)}</span>
              <span className={`shrink-0 tabular-nums ${t.bchDeltaSats < 0 ? "text-rose-600 dark:text-rose-400" : t.bchDeltaSats > 0 ? "text-emerald-700 dark:text-emerald-400" : "muted"}`}>
                {t.bchDeltaSats > 0 ? "+" : ""}{formatBch(t.bchDeltaSats)} BCH
              </span>
              {t.confirmations <= 0 && <span className="badge-yellow hidden sm:inline-flex">Pending</span>}
            </Link>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 text-sm text-rose-600">Could not load more: {error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {cursor != null && (
          <>
            <button className="btn-ghost" disabled={busy} onClick={() => more(20)}>{busy ? "Loading…" : "Load more"}</button>
            <button className="btn-ghost" disabled={busy} onClick={() => more(25, true)}>Load all</button>
          </>
        )}
        <span className="muted">Showing {txs.length.toLocaleString()} of {props.total.toLocaleString()}</span>
      </div>
    </div>
  );
}
