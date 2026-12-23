import Link from "next/link";
import QRCode from "qrcode";
import AddressTxList from "@/components/AddressTxList";
import CopyButton from "@/components/CopyButton";
import ErrorState from "@/components/ErrorState";
import TokenIcon from "@/components/TokenIcon";
import { getAddressSummary, getAddressTxs, getBchUsd, getTokenInfoLite, parseAddress } from "@/lib/bch";
import { errMsg } from "@/lib/errors";
import { formatBch, formatUnits, formatUsd, shortHash } from "@/lib/format";

export const dynamic = "force-dynamic";

function shortAddress(a: string) {
  const i = a.indexOf(":");
  const body = i >= 0 ? a.slice(i + 1) : a;
  return body.length > 20 ? `${a.slice(0, i + 1)}${body.slice(0, 7)}…${body.slice(-6)}` : a;
}

function AddressRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="muted">{label}</div>
      <div className="mt-0.5 flex items-center gap-2">
        <span className="mono min-w-0 flex-1" title={value}>{shortAddress(value)}</span>
        <CopyButton text={value} />
      </div>
    </div>
  );
}

export default async function AddressPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const raw = decodeURIComponent(address);
  const addr = parseAddress(raw);
  if (!addr)
    return <ErrorState title="Invalid address" message={`“${raw}” is not a valid mainnet BCH address.`} hint="Use a CashAddr such as bitcoincash:q… or a token-aware bitcoincash:z… address." />;

  let s;
  try {
    s = await getAddressSummary(addr);
  } catch (e) {
    return <ErrorState title="Could not load address" message={errMsg(e)} hint="The public Fulcrum servers may be busy. Try again, or change FULCRUM_SERVERS in .env." />;
  }

  const [usd, info, first, qr] = await Promise.all([
    getBchUsd(),
    getTokenInfoLite(s.tokens.map((t) => t.category)),
    getAddressTxs(addr, 0, 5).catch((e) => ({ error: errMsg(e) })),
    QRCode.toDataURL(addr.cashAddr, { margin: 1, width: 320 }),
  ]);
  const tokenNames = Object.fromEntries(Object.entries(info).map(([c, m]) => [c, m ? { symbol: m.symbol, decimals: m.decimals } : undefined]));
  const bch = s.balanceSats / 1e8;
  const isContract = addr.kind === "p2sh20" || addr.kind === "p2sh32";

  return (
    <div className="space-y-2 sm:space-y-5">
      <div className="card flex items-start gap-2 sm:gap-4">
        {/* Fixed square box + object-contain: the QR can never be stretched by the flex layout. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="QR code for the address" width={144} height={144} className="aspect-square h-20 w-20 shrink-0 rounded-lg bg-white object-contain p-1 sm:h-36 sm:w-36" />
        <div className="w-full min-w-0 flex-1 space-y-1 text-xs sm:space-y-3 sm:text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-semibold sm:text-lg">{isContract ? "Smart contract" : "Wallet"}</h1>
            {isContract && <span className="badge-purple">Script-hash address</span>}
          </div>
          <AddressRow label="Address" value={addr.cashAddr} />
          <AddressRow label="Token address (send tokens here)" value={addr.tokenAddr} />
        </div>
      </div>

      {s.warnings.map((w) => <p key={w} role="status" className="badge-yellow whitespace-normal">{w}</p>)}

      <div className="grid grid-cols-2 gap-1.5 sm:gap-3 sm:grid-cols-3">
        <div className="card col-span-2 sm:col-span-1">
          <div className="muted">BCH balance</div>
          <div className="mt-0.5 text-base font-semibold sm:text-lg">{formatBch(s.balanceSats)} BCH</div>
          {usd != null && <div className="muted">{formatUsd(bch * usd)}</div>}
          {s.unconfirmedSats !== 0 && <div className="muted">Unconfirmed: {s.unconfirmedSats > 0 ? "+" : ""}{formatBch(s.unconfirmedSats)}</div>}
        </div>
        <div className="card"><div className="muted">Transactions</div><div className="mt-0.5 text-base font-semibold sm:text-lg">{s.txCount.toLocaleString()}</div></div>
        <div className="card"><div className="muted">Tokens held</div><div className="mt-0.5 text-base font-semibold sm:text-lg">{s.tokens.length}</div></div>
      </div>

      <section>
        <h2 className="mb-2 font-semibold">CashTokens</h2>
        {s.tokens.length === 0 ? (
          <div className="card muted">This address holds no CashTokens.</div>
        ) : (
          <ul className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {s.tokens.map((t) => {
              const m = info[t.category];
              const title = m?.name ?? m?.symbol ?? "Unnamed token";
              return (
                <li key={t.category}>
                  <Link href={`/token/${t.category}`} className="flex items-center gap-2 p-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <TokenIcon src={m?.iconUrl} label={m?.symbol ?? m?.name} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{title}{m?.symbol && m.name && m.symbol !== m.name && <span className="muted"> · {m.symbol}</span>}</div>
                      <div className="muted font-mono text-xs" title={t.category}>{shortHash(t.category, 6)}</div>
                    </div>
                    <div className="max-w-[55%] break-words text-right tabular-nums">
                      {t.fungible !== "0" && (
                        <div className="font-medium">{formatUnits(t.fungible, m?.decimals ?? 0)}{m?.symbol && <span className="muted"> {m.symbol}</span>}</div>
                      )}
                      {t.fungible !== "0" && !m && <div className="muted text-xs">raw units</div>}
                      {t.nfts ? <div className="muted text-xs">{t.nfts} NFT{Number(t.nfts) === 1 ? "" : "s"}</div> : null}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {s.tokens.length >= 50 && <p className="muted mt-1">Names and icons are shown for the first 50 categories only.</p>}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Recent transactions</h2>
        {"error" in first ? (
          <ErrorState title="Could not load transactions" message={first.error} />
        ) : (
          <AddressTxList address={addr.cashAddr} initial={first.txs} initialCursor={first.nextCursor} total={first.total} tokenNames={tokenNames} />
        )}
      </section>

      <div className="card text-sm">
        <a className="link" target="_blank" rel="noreferrer" href={`https://blockchair.com/bitcoin-cash/address/${addr.cashAddr}`}>Open in Blockchair</a>
      </div>
    </div>
  );
}
