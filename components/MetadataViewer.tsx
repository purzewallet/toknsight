"use client";
import { useState } from "react";
import CopyButton from "./CopyButton";
import TokenIcon from "./TokenIcon";

interface MetadataViewerProps {
  json: unknown;
  category: string;
  name?: string;
  symbol?: string;
  decimals: number;
  description?: string;
  iconUrl?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

function versionText(value: unknown): string | undefined {
  if (isRecord(value)) {
    const parts = [value.major, value.minor, value.patch]
      .map((part) => typeof part === "number" && Number.isInteger(part) ? part : undefined);
    return parts.every((part) => part !== undefined) ? parts.join(".") : undefined;
  }
  return text(value);
}

function latestIdentity(json: unknown, category: string): Record<string, unknown> | undefined {
  if (!isRecord(json)) return undefined;
  const identities = json.identities;
  if (!isRecord(identities)) return undefined;
  const identity = identities[category];
  if (Array.isArray(identity)) {
    const latest = identity[identity.length - 1];
    return isRecord(latest) ? latest : undefined;
  }
  if (!isRecord(identity)) return undefined;
  const versions = Object.keys(identity).sort();
  const latest = versions.length ? identity[versions[versions.length - 1]] : undefined;
  return isRecord(latest) ? latest : undefined;
}

function metadataUris(json: unknown, category: string): { label: string; url: string }[] {
  const identity = latestIdentity(json, category);
  const uris = identity?.uris;
  if (!isRecord(uris)) return [];
  return Object.entries(uris)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && /^https?:\/\//i.test(entry[1]))
    .map(([label, url]) => ({ label, url }));
}

export default function MetadataViewer({
  json,
  category,
  name,
  symbol,
  decimals,
  description,
  iconUrl,
}: MetadataViewerProps) {
  const [tab, setTab] = useState<"overview" | "raw">("overview");
  const [pretty, setPretty] = useState(true);
  const rawText = pretty ? JSON.stringify(json, null, 2) : JSON.stringify(json);
  const identity = latestIdentity(json, category);
  const registryIdentity = isRecord(json) ? text(json.registryIdentity) : undefined;
  const version = isRecord(json) ? versionText(json.version) : undefined;
  const latestRevision = isRecord(json) ? text(json.latestRevision) : undefined;
  const token = isRecord(identity?.token) ? identity.token : undefined;
  const parsedName = text(identity?.name) ?? name;
  const parsedSymbol = text(token?.symbol) ?? symbol;
  const parsedDescription = text(identity?.description) ?? description;
  const parsedDecimals = typeof token?.decimals === "number" ? token.decimals : decimals;
  const uris = metadataUris(json, category);

  return (
    <div>
      <div role="tablist" className="mb-3 flex border-b border-slate-200 dark:border-slate-800">
        {(["overview", "raw"] as const).map((value) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
              tab === value
                ? "border-bch text-slate-900 dark:text-white"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            {value === "overview" ? "Overview" : "Raw JSON"}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <TokenIcon src={iconUrl} label={parsedSymbol ?? parsedName} size={48} />
            <div className="min-w-0">
              <h3 className="font-semibold">{parsedName ?? "Unnamed token"}{parsedSymbol && <span className="ml-1 text-slate-500 dark:text-slate-400">({parsedSymbol})</span>}</h3>
              {parsedDescription && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{parsedDescription}</p>}
            </div>
          </div>

          <dl className="grid gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 text-sm dark:border-slate-800 dark:bg-slate-800 sm:grid-cols-2">
            <div className="bg-white p-3 dark:bg-slate-900">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Token ID</dt>
              <dd className="mt-1 break-all font-mono text-xs">{category}</dd>
            </div>
            <div className="bg-white p-3 dark:bg-slate-900">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Decimals</dt>
              <dd className="mt-1 font-semibold">{parsedDecimals}</dd>
            </div>
            {registryIdentity && (
              <div className="bg-white p-3 dark:bg-slate-900">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Registry identity</dt>
                <dd className="mt-1 break-all font-mono text-xs">{registryIdentity}</dd>
              </div>
            )}
            {(version || latestRevision) && (
              <div className="bg-white p-3 dark:bg-slate-900">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Registry version</dt>
                <dd className="mt-1">{version ?? "—"}{latestRevision && <span className="text-slate-500 dark:text-slate-400"> · revision {latestRevision}</span>}</dd>
              </div>
            )}
          </dl>

          {uris.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Registered links</h3>
              <div className="flex flex-wrap gap-2">
                {uris.map(({ label, url }) => (
                  <a key={`${label}-${url}`} href={url} target="_blank" rel="noreferrer" className="rounded-full border border-violet-200 px-3 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50 dark:border-violet-800 dark:text-violet-300 dark:hover:bg-violet-950">
                    {label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div>
          <div className="mb-2 flex items-center gap-2">
            <div className="inline-flex overflow-hidden rounded-md border border-slate-300 text-xs dark:border-slate-700">
              {(["Pretty", "Raw"] as const).map((label) => (
                <button
                  key={label}
                  onClick={() => setPretty(label === "Pretty")}
                  className={`px-3 py-1 ${(label === "Pretty") === pretty ? "bg-bch text-white" : "hover:bg-slate-100 dark:hover:bg-slate-800"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <CopyButton text={rawText} label="Copy JSON" />
          </div>
          <pre className={`max-h-96 overflow-auto rounded-md bg-slate-100 p-3 font-mono text-xs dark:bg-slate-950 ${pretty ? "" : "whitespace-pre-wrap break-all"}`}>{rawText}</pre>
        </div>
      )}
    </div>
  );
}
