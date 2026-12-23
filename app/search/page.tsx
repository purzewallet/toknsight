import Link from "next/link";
import { redirect } from "next/navigation";
import ErrorState from "@/components/ErrorState";
import TokenIcon from "@/components/TokenIcon";
import { classifyQuery, parseAddress, searchTokens } from "@/lib/bch";
import { shortHash } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const kind = q ? await classifyQuery(q) : "invalid";
  if (kind === "token") redirect(`/token/${q.toLowerCase()}`);
  if (kind === "tx") redirect(`/tx/${q.toLowerCase()}`);
  if (kind === "address") redirect(`/address/${parseAddress(q)!.cashAddr}`);

  if (kind === "text") {
    const { hits, error } = await searchTokens(q);
    return (
      <div className="space-y-2">
        <h1 className="text-lg font-semibold">Tokens matching “{q}”</h1>
        {hits.length === 0 ? (
          <div className="card text-sm">
            <p>No token named or symbolled “{q}” was found.</p>
            {error && <p className="muted mt-2 break-words">{error}</p>}
            <p className="muted mt-2">Name search uses the Cauldron indexer, with the BCMR indexer as a fallback. If you know the token ID, paste it into the search box instead.</p>
          </div>
        ) : (
          <div className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {hits.map((h) => (
              <Link key={h.category} href={`/token/${h.category}`} className="flex items-center gap-2 p-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <TokenIcon src={h.iconUrl} label={h.symbol ?? h.name} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="break-words font-medium">{h.name ?? "Unnamed"} {h.symbol && <span className="muted">({h.symbol})</span>}</div>
                  <div className="mono muted">{shortHash(h.category, 12)}</div>
                </div>
              </Link>
            ))}
          </div>
        )}
        <p className="muted">Several tokens can share a name; check the token ID before trusting one.</p>
      </div>
    );
  }

  return (
    <ErrorState
      title="Nothing to look up"
      message={q ? `“${q}” is not a valid token ID, transaction ID or BCH address.` : "Enter a token name, token ID, transaction ID or BCH address."}
      hint="Token and transaction IDs are 64 hex characters. Addresses look like bitcoincash:q… or bitcoincash:z…"
    />
  );
}
