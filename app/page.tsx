import Link from "next/link";
import { faBitcoinSign, faChartPie, faCircleCheck, faClock } from "@fortawesome/free-solid-svg-icons";
import Icon from "@/components/Icon";
import { formatDate, formatUnits, formatUsd, shortHash } from "@/lib/format";
import { getBchMarketData } from "@/lib/bch";
import { getLatestBlockSummary } from "@/lib/chaingraph";

function seasonalTheme(month: number) {
  if (month === 11) return { label: "December", hero: "from-emerald-950 via-violet-950 to-red-950", accent: "text-emerald-200", backdrop: "season-winter" };
  if (month >= 2 && month <= 4) return { label: "Spring", hero: "from-violet-950 via-fuchsia-900 to-emerald-900", accent: "text-fuchsia-200", backdrop: "season-spring" };
  if (month >= 5 && month <= 7) return { label: "Summer", hero: "from-violet-950 via-blue-900 to-cyan-900", accent: "text-cyan-200", backdrop: "season-summer" };
  if (month >= 8 && month <= 10) return { label: "Autumn", hero: "from-violet-950 via-amber-900 to-orange-950", accent: "text-amber-200", backdrop: "season-autumn" };
  return { label: "Winter", hero: "from-purze-950 via-violet-950 to-slate-900", accent: "text-violet-200", backdrop: "season-winter" };
}

export default async function Home() {
  const [market, latestBlock] = await Promise.all([
    getBchMarketData(),
    getLatestBlockSummary().catch(() => null),
  ]);
  const tip = latestBlock?.height ?? null;
  const theme = seasonalTheme(new Date().getMonth());

  return (
    <div className={`seasonal-page ${theme.backdrop} space-y-3 sm:space-y-5`}>
      <section className={`overflow-hidden rounded-xl bg-gradient-to-br ${theme.hero} px-4 py-5 text-white shadow-purze sm:px-6 sm:py-7`}>
        <div className="max-w-2xl">
          <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${theme.accent}`}>{theme.label} · Bitcoin Cash explorer</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Explore the Bitcoin Cash network</h1>
          <p className="mt-2 text-sm text-violet-100">Look up CashTokens, addresses and transactions with live network data.</p>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3" aria-label="Network overview">
        <div className="card">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-100 text-sm text-bch dark:bg-violet-900/50"><Icon icon={faBitcoinSign} /></span>BCH price</div>
          <div className="mt-1 text-base font-semibold sm:text-lg">{market.priceUsd != null ? formatUsd(market.priceUsd) : "Unavailable"}</div>
        </div>
        <div className="card">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-100 text-sm text-bch dark:bg-violet-900/50"><Icon icon={faChartPie} /></span>Market cap</div>
          <div className="mt-1 text-base font-semibold sm:text-lg">{market.marketCapUsd != null ? formatUsd(market.marketCapUsd) : "Unavailable"}</div>
        </div>
        <div className="card">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-100 text-sm text-bch dark:bg-violet-900/50"><Icon icon={faCircleCheck} /></span>Network tip</div>
          <div className="mt-1 text-base font-semibold tabular-nums sm:text-lg">{tip != null ? tip.toLocaleString() : "Unavailable"}</div>
        </div>
        <div className="card">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-100 text-sm text-bch dark:bg-violet-900/50"><Icon icon={faClock} /></span>Latest block</div>
          <div className="mt-1 text-base font-semibold tabular-nums sm:text-lg">{latestBlock ? latestBlock.height.toLocaleString() : "Unavailable"}</div>
        </div>
      </section>

      <section className="card p-0">
        <div className="flex items-center justify-between border-b border-violet-100 px-3 py-2 dark:border-violet-900/50">
          <h2 className="font-semibold">Recent transactions</h2>
          {latestBlock && <span className="muted text-xs">{formatDate(latestBlock.timestamp)}</span>}
        </div>
        {latestBlock?.transactions.length ? (
          <div className="divide-y divide-violet-100 dark:divide-violet-900/50">
            {latestBlock.transactions.map((tx, index) => (
              <Link key={tx.hash} href={`/tx/${tx.hash}`} className="flex min-h-11 items-center gap-2 px-3 py-1.5 text-xs hover:bg-violet-50/70 dark:hover:bg-violet-950/40 sm:text-sm">
                <span className="link min-w-0 flex-1 truncate font-mono">{shortHash(tx.hash, 8)}</span>
                {index === 0 && <span className="badge-purple shrink-0">Latest</span>}
                <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">{formatUnits(tx.valueSats, 8)} BCH</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="muted px-3 py-4">Recent transactions are temporarily unavailable.</p>
        )}
      </section>

    </div>
  );
}
