// Bitcoin Cash Metadata Registries (BCMR): on-chain OP_RETURN parsing, IPFS/HTTPS fetching, indexer fallback.
import { hexToBytes } from "./cashaddr";
import type { TokenMeta } from "./types";

const gateways = () =>
  (process.env.IPFS_GATEWAYS ?? "https://ipfs.io/ipfs/,https://w3s.link/ipfs/,https://dweb.link/ipfs/,https://gateway.pinata.cloud/ipfs/")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const ipfsGatewayHosts = () => gateways().map((g) => new URL(g).host);

/** ipfs://CID/path → https gateway URL (first gateway unless idx given). Other URIs pass through. */
export function resolveUri(uri?: string, idx = 0): string | undefined {
  if (!uri) return undefined;
  if (uri.startsWith("ipfs://")) return (gateways()[idx] ?? gateways()[0]) + uri.slice(7).replace(/^ipfs\//, "");
  if (/^https?:\/\//.test(uri)) return uri;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(uri)) return "https://" + uri; // bare host per BCMR spec
  return undefined;
}

/** Parse `OP_RETURN "BCMR" <sha256> <uri>...` from a locking bytecode hex. */
export function parseBcmrOutput(lockingHex: string): { hash: string; uris: string[] } | null {
  if (!lockingHex.startsWith("6a")) return null;
  const b = hexToBytes(lockingHex);
  const pushes: number[][] = [];
  let i = 1;
  while (i < b.length) {
    const op = b[i++];
    let n: number;
    if (op === 0) {
      pushes.push([]);
      continue;
    } else if (op <= 75) n = op;
    else if (op === 0x4c) n = b[i++];
    else if (op === 0x4d) {
      n = b[i] | (b[i + 1] << 8);
      i += 2;
    } else break;
    pushes.push(b.slice(i, i + n));
    i += n;
  }
  const tag = pushes[0] ? String.fromCharCode(...pushes[0]) : "";
  if (tag !== "BCMR" || pushes.length < 2) return null;
  const hash = pushes[1].map((x) => x.toString(16).padStart(2, "0")).join("");
  const uris = pushes.slice(2).map((p) => Buffer.from(p).toString("utf8")).filter(Boolean);
  return { hash, uris };
}

async function fetchJson(url: string, revalidate = 3600): Promise<any> {
  const r = await fetch(url, { next: { revalidate }, signal: AbortSignal.timeout(9_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** Try each URI (and each IPFS gateway) until a registry JSON loads. */
export async function fetchRegistry(uris: string[]): Promise<{ json: any; uri: string } | null> {
  for (const uri of uris) {
    const tries = uri.startsWith("ipfs://") ? gateways().map((_, i) => resolveUri(uri, i)) : [resolveUri(uri)];
    for (const url of tries) {
      if (!url) continue;
      try {
        return { json: await fetchJson(url), uri };
      } catch {
        /* next */
      }
    }
  }
  return null;
}

function latestSnapshot(identity: any): any | null {
  if (!identity) return null;
  if (Array.isArray(identity)) return identity[identity.length - 1] ?? null; // older registry schema
  const keys = Object.keys(identity).sort(); // ISO timestamps sort chronologically
  return keys.length ? identity[keys[keys.length - 1]] : null;
}

export function metaFromRegistry(registry: any, category: string): TokenMeta | null {
  const identity = registry?.identities?.[category];
  const snap = latestSnapshot(identity);
  if (!snap) return null;
  const scoped = {
    registryIdentity: registry.registryIdentity,
    version: registry.version,
    latestRevision: registry.latestRevision,
    identities: { [category]: identity },
  };
  return {
    name: snap.name,
    symbol: snap.token?.symbol,
    decimals: Number(snap.token?.decimals ?? 0),
    description: snap.description,
    iconUrl: resolveUri(snap.uris?.icon),
    source: "bcmr-onchain",
    raw: scoped,
  };
}

/** BCMR indexer fallback (response field names are read defensively). */
export async function fetchIndexerMeta(category: string): Promise<TokenMeta | null> {
  const base = process.env.BCMR_API_URL ?? "https://bcmr.paytaca.com/api";
  try {
    const j = await fetchJson(`${base}/tokens/${category}/`, 600);
    const icon = j.icon ?? j.icon_url ?? j.uris?.icon ?? j.token?.icon;
    return {
      name: j.name,
      symbol: j.symbol ?? j.token?.symbol,
      decimals: Number(j.decimals ?? j.token?.decimals ?? 0),
      description: j.description,
      iconUrl: typeof icon === "string" ? resolveUri(icon) : undefined,
      source: "bcmr-indexer",
      raw: j,
    };
  } catch {
    return null;
  }
}

/** One request for many tokens: name, symbol and decimals from Cauldron's Riften indexer. Only complete entries (with decimals) are returned. */
async function fetchCauldronMetaByIds(ids: string[]): Promise<Record<string, TokenMeta>> {
  const base = process.env.CAULDRON_INDEXER_URL ?? "https://indexer.riften.net/cauldron";
  const j = await fetchJson(`${base}/tokens/list_cached_by_ids?ids=${ids.join(",")}`, 600);
  const out: Record<string, TokenMeta> = {};
  if (!Array.isArray(j)) return out;
  for (const it of j) {
    const raw = it?.token_id ?? it?.category ?? it?.id;
    const cat = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    const { name, symbol, decimals: dec, iconUrl } = cauldronTokenFields(it);
    if (!/^[0-9a-f]{64}$/.test(cat) || dec === undefined || !Number.isInteger(dec) || dec < 0 || dec > 18) continue;
    out[cat] = { name: name ?? symbol, symbol, decimals: dec, iconUrl, source: "bcmr-indexer" };
  }
  return out;
}

export async function getTokenInfoLite(categories: string[]): Promise<Record<string, TokenMeta | null>> {
  const list = categories.slice(0, 50);
  const result: Record<string, TokenMeta | null> = Object.fromEntries(list.map((c) => [c, null]));
  if (list.length === 0) return result;
  // Fast path: a single Cauldron indexer request covers most tokens.
  try {
    Object.assign(result, await fetchCauldronMetaByIds(list));
  } catch {
    /* fall through to the per-token BCMR lookup */
  }
  // Slow path only for tokens the first request did not know (also brings icons).
  const missing = list.filter((c) => !result[c]);
  const res = await Promise.allSettled(missing.map((c) => fetchIndexerMeta(c)));
  missing.forEach((c, i) => {
    const r = res[i];
    result[c] = r.status === "fulfilled" ? r.value : null;
  });
  return result;
}

export interface TokenSearchHit {
  category: string;
  name?: string;
  symbol?: string;
  iconUrl?: string;
}

function cauldronTokenFields(it: any): {
  name?: string;
  symbol?: string;
  decimals?: number;
  iconUrl?: string;
} {
  const clean = (v: unknown) =>
    typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 64) || undefined : undefined;
  const bcmr = it?.bcmr;
  const symbol = clean(it?.symbol ?? it?.ticker ?? it?.display_symbol ?? bcmr?.token?.symbol);
  const icon = it?.icon ?? it?.icon_url ?? it?.uris?.icon ?? bcmr?.uris?.icon;
  return {
    name: clean(it?.name ?? it?.display_name ?? bcmr?.name) ?? symbol,
    symbol,
    decimals: Number(it?.decimals ?? bcmr?.token?.decimals),
    iconUrl: typeof icon === "string" ? resolveUri(icon) : undefined,
  };
}

/** Name / symbol search against Cauldron's Riften indexer (every token with a Cauldron market), ranked by TVL. */
async function searchCauldron(q: string): Promise<TokenSearchHit[]> {
  const base = process.env.CAULDRON_INDEXER_URL ?? "https://indexer.riften.net/cauldron";
  const params = new URLSearchParams({ q: q.slice(0, 64), limit: "30", offset: "0", by: "tvl", order: "desc" });
  const j = await fetchJson(`${base}/tokens/search_cached?${params.toString()}`, 60);
  if (!Array.isArray(j)) return [];
  const seen = new Set<string>();
  const hits: TokenSearchHit[] = [];
  for (const it of j) {
    const raw = it?.token_id ?? it?.category ?? it?.id;
    const cat = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (!/^[0-9a-f]{64}$/.test(cat) || seen.has(cat)) continue;
    seen.add(cat);
    const { name, symbol, iconUrl } = cauldronTokenFields(it);
    hits.push({ category: cat, name, symbol, iconUrl });
  }
  const needle = q.trim().toLowerCase();
  // Exact symbol/name matches first; the indexer's TVL order is kept within each group.
  const rank = (h: TokenSearchHit) => ((h.symbol ?? "").toLowerCase() === needle || (h.name ?? "").toLowerCase() === needle ? 0 : 1);
  return hits.map((h, i) => ({ h, i })).sort((a, b) => rank(a.h) - rank(b.h) || a.i - b.i).map((x) => x.h);
}

/** Name / symbol search: Cauldron indexer first, then the BCMR indexer list endpoint (parameter names are tried in turn). */
export async function searchTokens(q: string): Promise<{ hits: TokenSearchHit[]; error?: string }> {
  let cauldronError: string | undefined;
  try {
    const hits = await searchCauldron(q);
    if (hits.length) return { hits };
  } catch (e) {
    cauldronError = `Cauldron indexer: ${e instanceof Error ? e.message : e}`;
  }
  const fallback = await searchBcmr(q);
  return fallback.hits.length ? fallback : { hits: [], error: [cauldronError, fallback.error].filter(Boolean).join("; ") };
}

async function searchBcmr(q: string): Promise<{ hits: TokenSearchHit[]; error?: string }> {
  const base = process.env.BCMR_API_URL ?? "https://bcmr.paytaca.com/api";
  const enc = encodeURIComponent(q);
  const needle = q.toLowerCase();
  const errors: string[] = [];
  for (const qs of [`search=${enc}&limit=30`, `name=${enc}&limit=30`, `symbol=${enc}&limit=30`]) {
    try {
      const j = await fetchJson(`${base}/tokens/?${qs}`, 300);
      const list: any[] = Array.isArray(j) ? j : j?.results ?? [];
      const hits: TokenSearchHit[] = [];
      for (const it of list) {
        const cat = String(it.category ?? it.id ?? it.token_id ?? it.token?.category ?? "").match(/[0-9a-f]{64}/i)?.[0];
        if (!cat) continue;
        const name: string | undefined = it.name ?? it.token?.name;
        const symbol: string | undefined = it.symbol ?? it.token?.symbol;
        if (!(name ?? "").toLowerCase().includes(needle) && !(symbol ?? "").toLowerCase().includes(needle)) continue;
        const icon = it.icon ?? it.icon_url ?? it.uris?.icon;
        hits.push({ category: cat.toLowerCase(), name, symbol, iconUrl: typeof icon === "string" ? resolveUri(icon) : undefined });
      }
      if (hits.length) return { hits };
      errors.push(`?${qs.split("=")[0]}= returned no matching tokens`);
    } catch (e) {
      errors.push(`?${qs.split("=")[0]}= ${e instanceof Error ? e.message : e}`);
    }
  }
  return { hits: [], error: errors.join("; ") };
}
