import Link from "next/link";
import CopyButton from "@/components/CopyButton";
import ErrorState from "@/components/ErrorState";
import TokenIcon from "@/components/TokenIcon";
import { getTokenInfoEnhanced, getTxView } from "@/lib/bch";
import { errMsg } from "@/lib/errors";
import { formatBch, formatDate, formatUnits, shortAddr, shortHash } from "@/lib/format";
import type { TokenData } from "@/lib/types";

export const dynamic = "force-dynamic";

function TokenLine({ t }: { t: TokenData }) {
  return (
    <div className="truncate text-[11px] sm:text-xs">
      <Link href={`/token/${t.category}`} className="link">{shortHash(t.category, 6)}</Link>
      {t.amount !== "0" && <span> · {t.amount} units</span>}
      {t.nft && <span> · NFT ({t.nft.capability}{t.nft.commitment ? `, commitment ${t.nft.commitment.slice(0, 24)}${t.nft.commitment.length > 24 ? "…" : ""}` : ""})</span>}
    </div>
  );
}

function MobileTokenDetails({ t }: { t: TokenData }) {
  return (
    <div className="space-y-1 text-xs">
      <div>Category: <Link href={`/token/${t.category}`} className="link break-all font-mono">{t.category}</Link></div>
      {t.amount !== "0" && <div>Amount: {t.amount} units</div>}
      {t.nft && (
        <div>
          NFT: {t.nft.capability}
          {t.nft.commitment && <div className="break-all">Commitment: {t.nft.commitment}</div>}
        </div>
      )}
    </div>
  );
}

function Who({ address, opReturn, coinbase }: { address?: string; opReturn?: boolean; coinbase?: boolean }) {
  if (coinbase) return <span className="muted">Coinbase (new coins)</span>;
  if (opReturn) return <span className="badge-slate">OP_RETURN (data)</span>;
  if (!address) return <span className="muted">Non-standard script</span>;
  return <Link href={`/address/${address}`} className="link font-mono text-[13px]" title={address}>{shortAddr(address)}</Link>;
}

function TransactionStatus({ confirmations }: { confirmations: number }) {
  const confirmed = confirmations > 0;
  const progress = confirmed ? Math.min(confirmations / 6, 1) : 0;
  const progressPercent = Math.round(progress * 100);
  const ringColor = confirmed ? "#10b981" : "#f59e0b";

  return (
    <div className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
      <div
        className="grid h-14 w-14 shrink-0 place-items-center rounded-full"
        style={{ background: `conic-gradient(${ringColor} ${progressPercent}%, #d1d5db ${progressPercent}% 100%)` }}
        role="progressbar"
        aria-label="Transaction confirmations"
        aria-valuemin={0}
        aria-valuemax={6}
        aria-valuenow={Math.min(confirmations, 6)}
      >
        <div className="grid h-10 w-10 place-items-center rounded-full bg-white text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-900 dark:text-slate-200">
          {confirmed ? `${Math.min(confirmations, 6)}/6` : "0/6"}
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Transaction status</div>
        <div className={`font-semibold ${confirmed ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>
          {confirmed ? "Confirmed" : "Pending"} ({confirmations.toLocaleString()} confirmation{confirmations === 1 ? "" : "s"})
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {confirmed ? `${Math.min(confirmations, 6)} of 6 confirmations` : "Waiting for confirmation"}
        </div>
      </div>
    </div>
  );
}

export default async function TxPage({ params }: { params: Promise<{ txid: string }> }) {
  const { txid } = await params;
  const id = txid.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(id)) return <ErrorState title="Invalid transaction ID" message="A transaction ID is 64 hexadecimal characters." />;

  let tx;
  try {
    tx = await getTxView(id);
  } catch (e) {
    return <ErrorState title="Transaction not found or API error" message={errMsg(e)} />;
  }

  const cats = new Map<string, { fungible: bigint; nfts: TokenData[] }>();
  for (const o of tx.outputs) {
    if (!o.token) continue;
    const e = cats.get(o.token.category) ?? { fungible: 0n, nfts: [] };
    e.fungible += BigInt(o.token.amount);
    if (o.token.nft) e.nfts.push(o.token);
    cats.set(o.token.category, e);
  }
  const categories = [...cats.keys()];
  const validCategories = categories.filter((category) => /^[0-9a-f]{64}$/i.test(category));
  const info = await getTokenInfoEnhanced(validCategories);
  const isTokenCategory = cats.has(tx.txid);

  return (
    <div className="space-y-2 sm:space-y-4">
      <div className="card space-y-3">
        <h1 className="text-lg font-semibold">Transaction</h1>
        <div className="flex items-start gap-2"><span className="mono">{tx.txid}</span><CopyButton text={tx.txid} /></div>
        <TransactionStatus confirmations={tx.confirmations} />
        <dl className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="muted">Block</dt><dd>{tx.blockHeight != null ? tx.blockHeight.toLocaleString() : "Mempool"}</dd></div>
          <div><dt className="muted">Block time</dt><dd>{tx.confirmations > 0 ? formatDate(tx.time) : "—"}</dd></div>
          <div><dt className="muted">Size</dt><dd>{tx.size != null ? `${tx.size.toLocaleString()} bytes` : "Unavailable"}</dd></div>
          <div><dt className="muted">Fee</dt><dd>{tx.feeSats != null ? `${formatBch(tx.feeSats)} BCH${tx.size ? ` (${(tx.feeSats / tx.size).toFixed(2)} sat/B)` : ""}` : "Unknown"}</dd></div>
        </dl>
        <div className="flex flex-wrap gap-4 text-sm">
          <a className="link" target="_blank" rel="noreferrer" href={`https://blockchair.com/bitcoin-cash/transaction/${tx.txid}`}>Blockchair</a>
          <a className="link" target="_blank" rel="noreferrer" href={`https://3xpl.com/bitcoin-cash/transaction/${tx.txid}`}>3xpl</a>
          {isTokenCategory && <Link className="link" href={`/token/${tx.txid}`}>View as token category</Link>}
        </div>
      </div>

      {cats.size > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">CashToken details</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {[...cats.entries()].map(([c, e]) => {
              const m = info[c];
              const valid = /^[0-9a-f]{64}$/i.test(c);
              return (
                <div key={c} className="card flex items-start gap-3 text-sm">
                  <TokenIcon src={m?.iconUrl} label={m?.symbol ?? m?.name} size={48} />
                  <div className="min-w-0 flex-1">
                    {valid ? (
                      <Link href={`/token/${c}`} className="link font-medium">{m?.name ?? "Unknown token"} {m?.symbol && `(${m.symbol})`}</Link>
                    ) : (
                      <span className="font-medium text-rose-700 dark:text-rose-300">Invalid token category</span>
                    )}
                    <div className="mono mt-1 break-all text-xs">Category: {c}</div>
                    {valid && m?.decimals !== undefined && <div className="muted mt-1 text-xs">{m.decimals} decimals</div>}
                    {e.fungible > 0n && <div className="mt-1">Amount sent: {formatUnits(e.fungible, m?.decimals ?? 0)} {m?.symbol ?? ""}</div>}
                    {e.nfts.length > 0 && <div className="mt-1">NFT outputs: {e.nfts.length}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid gap-2 sm:gap-4 lg:grid-cols-2">
        <section>
          <h2 className="mb-1 font-semibold">Inputs ({tx.inputs.length})</h2>
          <div className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {tx.inputs.map((i, n) => (
              <details key={n} className="group sm:hidden">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-2 py-1 text-[11px] [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1 truncate">{i.coinbase ? "Coinbase" : i.address ? shortAddr(i.address) : "Non-standard script"}</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">{i.valueSats != null ? `${formatBch(i.valueSats)} BCH` : ""}</span>
                  <span aria-hidden="true" className="text-slate-400 group-open:rotate-180">⌄</span>
                </summary>
                <div className="space-y-2 border-t border-slate-100 px-2 py-2 text-xs dark:border-slate-800">
                  {i.address ? (
                    <div>Address: <Link href={`/address/${i.address}`} className="link break-all font-mono">{i.address}</Link></div>
                  ) : (
                    <div>{i.coinbase ? "Coinbase (new coins)" : "Non-standard script"}</div>
                  )}
                  {!i.coinbase && (
                    <div>
                      Source: <Link href={`/tx/${i.txid}`} className="link break-all font-mono">{i.txid}</Link>:{i.vout}
                    </div>
                  )}
                  {i.token && <MobileTokenDetails t={i.token} />}
                </div>
              </details>
            ))}
            {tx.inputs.map((i, n) => (
              <div key={n} className="hidden items-start justify-between gap-3 p-3 text-sm sm:flex">
                <div className="min-w-0">
                  <Who address={i.address} coinbase={i.coinbase} />
                  {!i.coinbase && <div className="muted text-xs">from <Link className="link" href={`/tx/${i.txid}`}>{shortHash(i.txid, 6)}</Link>:{i.vout}</div>}
                  {i.token && <TokenLine t={i.token} />}
                </div>
                <div className="whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">{i.valueSats != null ? `${formatBch(i.valueSats)} BCH` : ""}</div>
              </div>
            ))}
          </div>
          {tx.inputsTruncated && <p className="muted mt-1">Only the first 150 inputs were resolved; the fee is not shown.</p>}
        </section>
        <section>
          <h2 className="mb-1 font-semibold">Outputs ({tx.outputs.length})</h2>
          <div className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {tx.outputs.map((o) => (
              <details key={o.n} className="group sm:hidden">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-2 py-1 text-[11px] [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1 truncate">{o.opReturn ? "OP_RETURN" : o.address ? shortAddr(o.address) : "Non-standard script"}</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">{formatBch(o.valueSats)} BCH</span>
                  <span aria-hidden="true" className="text-slate-400 group-open:rotate-180">⌄</span>
                </summary>
                <div className="space-y-2 border-t border-slate-100 px-2 py-2 text-xs dark:border-slate-800">
                  {o.opReturn ? (
                    <div>OP_RETURN (data)</div>
                  ) : o.address ? (
                    <div>Address: <Link href={`/address/${o.address}`} className="link break-all font-mono">{o.address}</Link></div>
                  ) : (
                    <div>Non-standard script</div>
                  )}
                  {o.token && <MobileTokenDetails t={o.token} />}
                </div>
              </details>
            ))}
            {tx.outputs.map((o) => (
              <div key={o.n} className="hidden items-start justify-between gap-3 p-3 text-sm sm:flex">
                <div className="min-w-0">
                  <Who address={o.address} opReturn={o.opReturn} />
                  {o.token && <TokenLine t={o.token} />}
                </div>
                <div className="whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">{formatBch(o.valueSats)} BCH</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
