import Link from "next/link";
import { Suspense } from "react";
import { faCircleCheck, faFire } from "@fortawesome/free-solid-svg-icons";
import Icon from "@/components/Icon";
import CopyButton from "@/components/CopyButton";
import ErrorState from "@/components/ErrorState";
import HoldersTable from "@/components/HoldersTable";
import MetadataViewer from "@/components/MetadataViewer";
import Tabs from "@/components/Tabs";
import TokenIcon from "@/components/TokenIcon";
import { getBchUsd, getTokenHolders, getTokenOverview, getTokenPriceSats, resolveUri } from "@/lib/bch";
import { errMsg } from "@/lib/errors";
import { formatDate, formatUnits, shortHash } from "@/lib/format";

export const dynamic = "force-dynamic";

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="card">
      <div className="muted">{label}</div>
      <div className="mt-1 break-all text-base font-semibold">{children}</div>
    </div>
  );
}

async function CirculatingStats({ tokenId, total, decimals }: { tokenId: string; total: string; decimals: number }) {
  try {
    const h = await getTokenHolders(tokenId);
    const burned = BigInt(total) - BigInt(h.circulating);
    return (
      <>
        <Stat label="Circulating supply (unspent)">{formatUnits(h.circulating, decimals)}</Stat>
        <Stat label="Burned / unaccounted">{burned > 0n ? formatUnits(burned, decimals) : "0"}</Stat>
      </>
    );
  } catch (e) {
    return <div className="card sm:col-span-2 text-sm text-rose-600">Circulating supply unavailable: {errMsg(e)}</div>;
  }
}

export default async function TokenPage({ params }: { params: Promise<{ tokenId: string }> }) {
  const { tokenId } = await params;
  const id = tokenId.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(id))
    return <ErrorState title="Invalid token ID" message="A token ID is 64 hexadecimal characters." />;

  let t;
  try {
    t = await getTokenOverview(id);
  } catch (e) {
    return <ErrorState title="Token not found or API error" message={errMsg(e)} hint="If this is a valid ID, the public API may be rate limited — try again shortly." />;
  }
  const [bchUsd, priceSats] = await Promise.all([getBchUsd(), getTokenPriceSats(id, t.meta.decimals)]);
  const m = t.meta;
  const metaHref = resolveUri(t.metadataUri);

  const overview = (
    <div className="space-y-3">
      {t.notices.map((n) => <p key={n} role="status" className="badge-yellow whitespace-normal">{n}</p>)}
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Total supply (genesis)">{formatUnits(t.totalSupply, m.decimals)}</Stat>
        <Suspense fallback={<><div className="skeleton h-20" /><div className="skeleton h-20" /></>}>
          <CirculatingStats tokenId={id} total={t.totalSupply} decimals={m.decimals} />
        </Suspense>
        <Stat label="Decimals">{m.decimals}</Stat>
      </div>

      <div className="card">
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 sm:gap-y-4">
          <div>
            <dt className="muted">Genesis transaction</dt>
            <dd><Link className="link mono" href={`/tx/${t.genesisTxid}`}>{t.genesisTxid}</Link></dd>
          </div>
          <div>
            <dt className="muted">Genesis time</dt>
            <dd>{formatDate(t.genesisTime)}{t.genesisHeight != null && <span className="muted"> · block {t.genesisHeight.toLocaleString()}</span>}</dd>
          </div>
          <div>
            <dt className="muted">Authchain length</dt>
            <dd>{t.authchainLength}{t.authchainTruncated && "+"} transactions · {t.metadataUpdates} metadata update{t.metadataUpdates === 1 ? "" : "s"}</dd>
          </div>
          <div>
            <dt className="muted">AuthHead</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <Link className="link mono" href={`/tx/${t.authHead.txid}`}>{shortHash(t.authHead.txid, 12)}</Link>
              {t.authchainTruncated ? <span className="badge-yellow">Chain exceeds the {t.authchainLimit}-step explorer limit — head not reached</span> : t.authHead.burned ? <span className="badge-red"><Icon icon={faFire} className="mr-1" />Burned</span> : <span className="badge-green"><Icon icon={faCircleCheck} className="mr-1" />Active</span>}
            </dd>
          </div>
          <div>
            <dt className="muted">Last authchain update</dt>
            <dd>{formatDate(t.lastUpdate.time)} · {t.lastUpdate.type}</dd>
          </div>
          <div>
            <dt className="muted">Metadata location</dt>
            <dd className="break-all">
              {t.metadataUri ? (metaHref ? <a className="link" href={metaHref} target="_blank" rel="noreferrer">{t.metadataUri}</a> : t.metadataUri) : "None registered on-chain"}
            </dd>
          </div>
        </dl>
      </div>

      <div className="card">
        <h2 className="mb-2 font-semibold">Metadata</h2>
        {m.warning && <p className="badge-yellow mb-3 whitespace-normal">{m.warning}</p>}
        {m.raw ? (
          <MetadataViewer
            json={m.raw}
            category={id}
            name={m.name}
            symbol={m.symbol}
            decimals={m.decimals}
            description={m.description}
            iconUrl={m.iconUrl}
          />
        ) : (
          <p className="muted">No metadata available for this token.</p>
        )}
      </div>

      <div className="card text-sm">
        <h2 className="mb-2 font-semibold">Open in other explorers</h2>
        <div className="flex flex-wrap gap-4">
          <a className="link" target="_blank" rel="noreferrer" href={`https://tokenexplorer.cash/?tokenId=${id}`}>tokenexplorer.cash</a>
          <a className="link" target="_blank" rel="noreferrer" href={`https://blockchair.com/bitcoin-cash/transaction/${id}`}>Blockchair (as tx)</a>
          <a className="link" target="_blank" rel="noreferrer" href={`https://3xpl.com/bitcoin-cash/transaction/${id}`}>3xpl (as tx)</a>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="card flex flex-wrap items-center gap-2.5 sm:gap-4">
        <TokenIcon src={m.iconUrl} label={m.symbol ?? m.name} size={56} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold">
            {m.name ?? "Unnamed token"} {m.symbol && <span className="muted">({m.symbol})</span>}
          </h1>
          <div className="mt-1 flex items-start gap-2">
            <span className="mono">{id}</span>
            <CopyButton text={id} />
          </div>
          <Link href={`/tx/${id}`} className="link text-xs">This ID is also a transaction — view it as one</Link>
        </div>
      </div>
      <Tabs
        tabs={[
          { id: "overview", label: "Overview", content: overview },
          {
            id: "holders",
            label: "Holders",
            content: <HoldersTable tokenId={id} decimals={m.decimals} symbol={m.symbol} totalSupply={t.totalSupply} priceSats={priceSats} bchUsd={bchUsd} />,
          },
        ]}
      />
    </div>
  );
}
