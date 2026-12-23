import { getTip, listUnspent } from "@/lib/fulcrum";
import { gql, getRawTx, isTokenCategory } from "@/lib/chaingraph";
import { fetchIndexerMeta } from "@/lib/bcmr";
import { getAddressSummary, getTokenOverview, parseAddress } from "@/lib/bch";
import { errMsg } from "@/lib/errors";

export const dynamic = "force-dynamic";

async function run(name: string, fn: () => Promise<unknown>) {
  const t = Date.now();
  try {
    const v = await fn();
    return { name, ok: true, ms: Date.now() - t, detail: typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2).slice(0, 1500) };
  } catch (e) {
    return { name, ok: false, ms: Date.now() - t, detail: errMsg(e) };
  }
}

export default async function Status({ searchParams }: { searchParams: Promise<{ token?: string; address?: string }> }) {
  const sp = await searchParams;
  const token = (sp.token ?? "c9696fd9579b6703bd955a34a9c7b47fd06f71eaf158b7d5673cc60fbc0c6229").toLowerCase();
  const address = sp.address?.trim();
  const addr = address ? parseAddress(address) : null;

  const checks = await Promise.all([
    run("Fulcrum: chain tip", async () => `height ${await getTip()}`),
    run("Chaingraph: latest block", async () => (await gql<{ block: { height: string }[] }>(`{ block(order_by:{height:desc}, limit:1){ height } }`, {}, 0)).block[0]),
    run("Chaingraph: token category exists", async () => String(await isTokenCategory(token))),
    run("Chaingraph: authbase transaction", async () => { const t = await getRawTx(token); return t ? `found, ${t.outputs.length} outputs` : "NOT FOUND"; }),
    run("BCMR indexer: token record", async () => { const m = await fetchIndexerMeta(token); return m ?? "no record / request failed"; }),
    run("Token overview (full pipeline)", async () => { const o = await getTokenOverview(token); return { ...o, meta: { ...o.meta, raw: o.meta.raw ? "(present)" : undefined } }; }),
    ...(addr
      ? [
          run("Fulcrum: listunspent (token_data present?)", async () => { const l = await listUnspent(addr.lockingHex); return { utxos: l.length, withTokenData: l.filter((u) => u.token_data).length }; }),
          run("Address summary (full pipeline)", async () => { const s = await getAddressSummary(addr); return { ...s, tokens: s.tokens.length, firstTokens: s.tokens.slice(0, 3) }; }),
        ]
      : []),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Diagnostics</h1>
      <form className="card flex flex-wrap gap-2" action="/status">
        <input name="token" defaultValue={token} className="input min-w-0 flex-1" aria-label="Token ID" />
        <input name="address" defaultValue={address ?? ""} placeholder="Optional BCH address" className="input min-w-0 flex-1" aria-label="Address" />
        <button className="btn">Run checks</button>
      </form>
      {address && !addr && <p className="badge-red">That address is not valid.</p>}
      {checks.map((c) => (
        <div key={c.name} className="card">
          <div className="flex items-center gap-2">
            <span className={c.ok ? "badge-green" : "badge-red"}>{c.ok ? "OK" : "FAILED"}</span>
            <span className="font-medium">{c.name}</span>
            <span className="muted">{c.ms} ms</span>
          </div>
          <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2 text-xs dark:bg-slate-950">{c.detail}</pre>
        </div>
      ))}
    </div>
  );
}
