// Single provider facade. Swap providers by editing the functions below; pages/components only import from here.
import { ApiError, NotFoundError } from "./errors";
import { lockingToAddress, parseAddress } from "./cashaddr";
import * as cg from "./chaingraph";
import * as fx from "./fulcrum";
import { fetchIndexerMeta, fetchRegistry, getTokenInfoLite, ipfsGatewayHosts, metaFromRegistry, parseBcmrOutput, resolveUri } from "./bcmr";
import type { AddrInfo, AddrTx, AddressSummary, HoldersResult, TokenOverview, TokenMeta, TokenData, TxView, TxInput, TxOutput } from "./types";

export { getTokenInfoLite, resolveUri, searchTokens } from "./bcmr";
export { parseAddress } from "./cashaddr";

export const providerInfo = () => ({
  chaingraph: cg.chaingraphHosts(),
  fulcrum: fx.fulcrumHosts(),
  ipfs: ipfsGatewayHosts(),
  bcmrIndexer: new URL(process.env.BCMR_API_URL ?? "https://bcmr.paytaca.com/api").host,
  price: new URL(process.env.PRICE_API_URL ?? "https://api.coingecko.com/api/v3/simple/price").host,
});

const isHex64 = (s: string) => /^[0-9a-f]{64}$/i.test(s);
const hexOf = (h: string) => cg.unbytea(h).toLowerCase();
const num = (v: unknown) => Number(cg.toBig(v));

/* ------------------------------ prices ------------------------------ */

/** BCH issued at a block height, from the subsidy schedule (50 BCH, halving every 210,000 blocks). */
function supplyAtHeight(height: number): number {
  let supply = 0;
  for (let start = 0, reward = 50; start <= height; start += 210_000, reward /= 2) {
    supply += Math.min(210_000, height - start + 1) * reward;
  }
  return supply;
}

/** Price × issued supply, for when the price provider gives no market cap. */
async function estimateMarketCap(priceUsd: number): Promise<number | null> {
  try {
    const latest = await cg.getLatestBlockSummary();
    return latest ? priceUsd * supplyAtHeight(latest.height) : null;
  } catch {
    return null;
  }
}

export async function getBchMarketData(): Promise<{ priceUsd: number | null; marketCapUsd: number | null }> {
  try {
    const url = new URL(process.env.PRICE_API_URL ?? "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin-cash&vs_currencies=usd");
    url.searchParams.set("include_market_cap", "true");
    const key = process.env.COINGECKO_API_KEY;
    const r = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "ToknSight/1.0", ...(key ? { "x-cg-demo-api-key": key } : {}) },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(6000),
    });
    if (r.ok) {
      const data = (await r.json())?.["bitcoin-cash"];
      if (typeof data?.usd === "number") {
        return {
          priceUsd: data.usd,
          marketCapUsd: data?.usd_market_cap > 0 ? data.usd_market_cap : await estimateMarketCap(data.usd),
        };
      }
    } else console.warn(`CoinGecko price request failed: HTTP ${r.status}`);
  } catch {
    // Try the fallback provider below.
  }

  try {
    const r = await fetch("https://api.coinbase.com/v2/exchange-rates?currency=BCH", {
      headers: { accept: "application/json", "user-agent": "ToknSight/1.0" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return { priceUsd: null, marketCapUsd: null };
    const price = Number((await r.json())?.data?.rates?.USD);
    if (!Number.isFinite(price) || price <= 0) return { priceUsd: null, marketCapUsd: null };
    return { priceUsd: price, marketCapUsd: await estimateMarketCap(price) };
  } catch {
    return { priceUsd: null, marketCapUsd: null };
  }
}

export async function getBchUsd(): Promise<number | null> {
  return (await getBchMarketData()).priceUsd;
}

/** Satoshis per whole token, or null (disabled unless TOKEN_PRICE_URL_TEMPLATE is set). */
export async function getTokenPriceSats(tokenId: string, decimals: number): Promise<number | null> {
  const tpl = process.env.TOKEN_PRICE_URL_TEMPLATE;
  if (!tpl) return null;
  try {
    const r = await fetch(tpl.replace("{tokenId}", tokenId), { next: { revalidate: 60 }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = await r.json();
    const p = Number(j?.price ?? j?.current_price);
    return Number.isFinite(p) && p > 0 ? p * 10 ** decimals : null;
  } catch {
    return null;
  }
}

/* ------------------------------ search ------------------------------ */

export async function classifyQuery(q: string): Promise<"token" | "tx" | "address" | "text" | "invalid"> {
  if (isHex64(q)) {
    try {
      if (await cg.isTokenCategory(q.toLowerCase())) return "token";
    } catch {
      /* fall back to tx */
    }
    return "tx";
  }
  if (parseAddress(q)) return "address";
  return q.length >= 2 ? "text" : "invalid";
}

/* ------------------------------ token ------------------------------ */

interface Step {
  txid: string;
  height: number | null;
  time: number | null;
  bcmr: { hash: string; uris: string[] } | null;
  burned: boolean;
  tokenOuts: { category: string; amount: bigint }[];
}

async function authchainChaingraph(id: string): Promise<{ steps: Step[]; truncated: boolean }> {
  const { steps, truncated } = await cg.walkAuthchain(id);
  return {
    truncated,
    steps: steps.map((t) => {
      const blk = t.block_inclusions[0]?.block;
      const out0 = t.outputs.find((o) => num(o.output_index) === 0);
      return {
        txid: hexOf(t.hash),
        height: blk ? num(blk.height) : null,
        time: blk ? num(blk.timestamp) : null,
        bcmr: t.outputs.map((o) => parseBcmrOutput(hexOf(o.locking_bytecode))).find(Boolean) ?? null,
        burned: out0 ? hexOf(out0.locking_bytecode).startsWith("6a") : false,
        tokenOuts: t.outputs.filter((o) => o.token_category).map((o) => ({ category: hexOf(o.token_category!), amount: cg.toBig(o.fungible_token_amount) })),
      };
    }),
  };
}

/** Fallback: find each spender of output #0 through the history of its locking script. */
async function authchainFulcrum(id: string): Promise<{ steps: Step[]; truncated: boolean }> {
  const tip = await fx.getTip();
  const maxSteps = cg.authchainMaxSteps();
  const toStep = (raw: any): Step => {
    const confs = raw.confirmations ?? 0;
    const vout: any[] = raw.vout ?? [];
    return {
      txid: raw.txid,
      height: confs > 0 ? tip - confs + 1 : null,
      time: raw.time ?? raw.blocktime ?? null,
      bcmr: vout.map((o) => parseBcmrOutput(o.scriptPubKey?.hex ?? "")).find(Boolean) ?? null,
      burned: (vout[0]?.scriptPubKey?.hex ?? "").startsWith("6a"),
      tokenOuts: vout.filter((o) => o.tokenData?.category).map((o) => ({ category: o.tokenData.category, amount: BigInt(o.tokenData.amount ?? "0") })),
    };
  };
  let cur = await fx.getRawTxVerbose(id);
  const steps: Step[] = [toStep(cur)];
  let truncated = false;
  while (true) {
    if (steps.length >= maxSteps) {
      truncated = true;
      break;
    }
    const lock: string = cur.vout?.[0]?.scriptPubKey?.hex ?? "";
    if (!lock || lock.startsWith("6a")) break;
    if (await fx.getUtxoInfo(cur.txid, 0)) break; // still unspent → this is the AuthHead
    const full = await fx.getHistory(lock);
    const idx = full.findIndex((h) => h.tx_hash === cur.txid);
    const cands = full.slice(idx + 1, idx + 1 + 300);
    let next: any = null;
    for (let i = 0; i < cands.length && !next; i += 8) {
      const raws = await Promise.all(cands.slice(i, i + 8).map((h) => fx.getRawTxVerbose(h.tx_hash)));
      next = raws.find((r) => (r.vin ?? []).some((v: any) => v.txid === cur.txid && v.vout === 0)) ?? null;
    }
    if (!next) break;
    cur = next;
    steps.push(toStep(cur));
  }
  return { steps, truncated };
}

export async function getTokenOverview(tokenId: string): Promise<TokenOverview> {
  const id = tokenId.toLowerCase();
  const notices: string[] = [];
  let chain: { steps: Step[]; truncated: boolean };
  try {
    chain = await authchainChaingraph(id);
  } catch (cgErr) {
    try {
      chain = await authchainFulcrum(id);
      notices.push("Chaingraph was unreachable, so the authchain was traced through Fulcrum. The Holders tab still needs Chaingraph.");
    } catch (fxErr) {
      throw new ApiError(`Chaingraph: ${(cgErr as Error).message} | Fulcrum: ${(fxErr as Error).message}`);
    }
  }
  const { steps: view, truncated } = chain;
  if (view.length === 0) throw new NotFoundError("No transaction with this ID was found, so it cannot be a token category.");
  if (view.length < 2) throw new NotFoundError("This transaction exists but its output #0 was never spent, so no token was created from it.");

  const genesis = view[1];
  const totalSupply = genesis.tokenOuts.filter((o) => o.category === id).reduce((s, o) => s + o.amount, 0n);
  const head = view[view.length - 1];
  const updates = view.filter((s) => s.bcmr);
  const latest = updates[updates.length - 1]?.bcmr ?? null;

  let meta: TokenOverview["meta"] = { decimals: 0, source: "none" };
  let warning: string | undefined;
  if (latest?.uris.length) {
    const reg = await fetchRegistry(latest.uris);
    if (reg) {
      const m = metaFromRegistry(reg.json, id);
      if (m) meta = m;
      else warning = "The latest on-chain registry loaded but does not list this token.";
    } else warning = `The on-chain registry (${latest.uris[0]}) could not be fetched from any IPFS gateway / host.`;
  } else warning = "No BCMR metadata registration found in the authchain.";
  if (meta.source === "none") {
    const fb = await fetchIndexerMeta(id);
    if (fb) meta = { ...fb, warning: `${warning} Showing data from the BCMR indexer instead.` };
    else meta = { ...meta, warning: `${warning} The BCMR indexer has no record either.` };
  }

  return {
    tokenId: id,
    genesisTxid: genesis.txid,
    genesisHeight: genesis.height,
    genesisTime: genesis.time,
    totalSupply: totalSupply.toString(),
    authchainLength: view.length,
    authchainTruncated: truncated,
    authchainLimit: cg.authchainMaxSteps(),
    metadataUpdates: updates.length,
    authHead: { txid: head.txid, burned: head.burned },
    lastUpdate: {
      time: head.time,
      type: head.burned
        ? "Authority burned (identity output → OP_RETURN)"
        : head.bcmr
        ? "Metadata update (BCMR registration)"
        : "Authority transfer (no metadata change)",
    },
    metadataUri: latest?.uris[0],
    meta,
    notices,
  };
}

export async function getTokenHolders(tokenId: string): Promise<HoldersResult> {
  return cg.fetchHolders(tokenId.toLowerCase());
}

export async function getTokenInfoEnhanced(categories: string[]): Promise<Record<string, TokenMeta | null>> {
  const list = categories.filter((category) => /^[0-9a-f]{64}$/i.test(category)).slice(0, 20);
  const result = await getTokenInfoLite(list);
  const missing = list.filter((category) => !result[category]);

  await Promise.all(
    missing.map(async (category) => {
      try {
        const overview = await getTokenOverview(category);
        result[category] = overview.meta;
      } catch {
        // Metadata is optional; the transaction remains usable without it.
      }
    })
  );

  return result;
}

/* ------------------------------ transactions ------------------------------ */

const sats = (o: any): number => (typeof o.value_satoshi === "number" ? o.value_satoshi : Math.round((o.value ?? 0) * 1e8));

function toTokenData(td: any): TokenData | undefined {
  if (!td?.category) return undefined;
  return {
    category: td.category,
    amount: String(td.amount ?? "0"),
    nft: td.nft ? { capability: td.nft.capability, commitment: td.nft.commitment ?? "" } : undefined,
  };
}

function toOutput(o: any): TxOutput {
  const hex: string = o.scriptPubKey?.hex ?? "";
  const token = toTokenData(o.tokenData);
  const info = lockingToAddress(hex);
  return {
    n: o.n,
    valueSats: sats(o),
    lockingHex: hex,
    address: info ? (token ? info.tokenAddr : info.cashAddr) : undefined,
    opReturn: hex.startsWith("6a"),
    token,
  };
}

function toChaingraphOutput(o: cg.RawOut, n: number): TxOutput {
  const hex = cg.unbytea(o.locking_bytecode);
  const token = o.token_category
    ? {
        category: cg.unbytea(o.token_category),
        amount: cg.toBig(o.fungible_token_amount).toString(),
        nft: o.nonfungible_token_capability
          ? { capability: o.nonfungible_token_capability, commitment: cg.unbytea(o.nonfungible_token_commitment ?? "") }
          : undefined,
      }
    : undefined;
  const info = lockingToAddress(hex);
  return {
    n,
    valueSats: num(o.value_satoshis),
    lockingHex: hex,
    address: info ? (token ? info.tokenAddr : info.cashAddr) : undefined,
    opReturn: hex.startsWith("6a"),
    token,
  };
}

export async function getTxView(txid: string): Promise<TxView> {
  if (!isHex64(txid)) throw new ApiError("Invalid transaction ID", 400);
  const id = txid.toLowerCase();
  const [raw, latest] = await Promise.all([cg.getTxWithInputs(id), cg.getLatestBlockSummary()]);
  if (!raw) throw new NotFoundError("Transaction not found");
  const block = raw.block_inclusions[0]?.block;
  const blockHeight = block ? num(block.height) : null;
  const confs = blockHeight != null && latest ? Math.max(1, latest.height - blockHeight + 1) : 0;

  const inputs: TxInput[] = raw.inputs.map((v) => {
    const previousTxid = cg.unbytea(v.outpoint_transaction_hash);
    const vout = Number(v.outpoint_index);
    const p = v.outpoint ? toChaingraphOutput(v.outpoint, vout) : null;
    return {
      txid: previousTxid,
      vout,
      coinbase: /^0+$/.test(previousTxid),
      address: p?.address,
      lockingHex: p?.lockingHex,
      valueSats: p?.valueSats,
      token: p?.token,
    };
  });
  const outputs: TxOutput[] = raw.outputs.map((o) => toChaingraphOutput(o, Number(o.output_index)));
  const allKnown = inputs.every((i) => i.coinbase || i.valueSats !== undefined);
  const isCoinbase = inputs.some((i) => i.coinbase);
  const fee =
    allKnown && !isCoinbase
      ? inputs.reduce((s, i) => s + (i.valueSats ?? 0), 0) - outputs.reduce((s, o) => s + o.valueSats, 0)
      : null;

  return {
    txid: id,
    confirmations: confs,
    blockHeight,
    time: block ? num(block.timestamp) : null,
    size: num(raw.size_bytes),
    feeSats: fee,
    inputs,
    outputs,
    inputsTruncated: false,
  };
}

/* ------------------------------ addresses ------------------------------ */

type UtxoResult = { bchSats: number; tokens: Map<string, { fungible: bigint; nfts: number; utxos: number }> };

/** Exact UTXO set derived from the address history + decoded transactions (works on any Fulcrum). */
async function utxosFromHistory(lockingHex: string, maxTx = 250): Promise<UtxoResult> {
  const hist = await fx.getHistory(lockingHex);
  if (hist.length > maxTx) throw new Error(`address has ${hist.length} transactions (history scan limit is ${maxTx})`);
  const raws: any[] = [];
  for (let i = 0; i < hist.length; i += 10) raws.push(...(await Promise.all(hist.slice(i, i + 10).map((h) => fx.getRawTxVerbose(h.tx_hash)))));
  const spent = new Set<string>();
  for (const r of raws) for (const v of r.vin ?? []) if (v.txid) spent.add(`${v.txid}:${v.vout}`);
  let bch = 0;
  const tokens: UtxoResult["tokens"] = new Map();
  for (const r of raws)
    for (const o of r.vout ?? []) {
      if ((o.scriptPubKey?.hex ?? "").toLowerCase() !== lockingHex || spent.has(`${r.txid}:${o.n}`)) continue;
      bch += sats(o);
      const td = toTokenData(o.tokenData);
      if (td) {
        const e = tokens.get(td.category) ?? { fungible: 0n, nfts: 0, utxos: 0 };
        e.fungible += BigInt(td.amount);
        if (td.nft) e.nfts += 1;
        e.utxos += 1;
        tokens.set(td.category, e);
      }
    }
  return { bchSats: bch, tokens };
}

async function loadUtxos(lockingHex: string): Promise<UtxoResult> {
  const errs: string[] = [];
  try {
    const list = await fx.listUnspent(lockingHex);
    const tokens: UtxoResult["tokens"] = new Map();
    let bch = 0;
    for (const u of list) {
      bch += u.value;
      const td = u.token_data;
      if (td?.category) {
        const e = tokens.get(td.category) ?? { fungible: 0n, nfts: 0, utxos: 0 };
        e.fungible += BigInt(td.amount ?? "0");
        if (td.nft) e.nfts += 1;
        e.utxos += 1;
        tokens.set(td.category, e);
      }
    }
    return { bchSats: bch, tokens };
  } catch (e) {
    errs.push(`Fulcrum listunspent: ${(e as Error).message}`);
  }
  try {
    return await cg.fetchAddressUtxos(lockingHex);
  } catch (e) {
    errs.push(`Chaingraph: ${(e as Error).message}`);
  }
  try {
    return await utxosFromHistory(lockingHex);
  } catch (e) {
    errs.push(`history scan: ${(e as Error).message}`);
    throw new ApiError(errs.join(" | "));
  }
}

export async function getAddressSummary(addr: AddrInfo): Promise<AddressSummary> {
  const warnings: string[] = [];
  const [bal, utxo, hist] = await Promise.allSettled([fx.getBalance(addr.lockingHex), loadUtxos(addr.lockingHex), fx.getHistory(addr.lockingHex)]);

  let balanceSats = 0;
  let unconfirmedSats = 0;
  if (bal.status === "fulfilled") {
    balanceSats = bal.value.confirmed;
    unconfirmedSats = bal.value.unconfirmed;
  } else if (utxo.status === "fulfilled") {
    balanceSats = utxo.value.bchSats;
    warnings.push("Fulcrum balance unavailable; balance computed from Chaingraph UTXOs.");
  } else throw new ApiError(`Could not load balance: ${(bal.reason as Error)?.message}`);

  const tokens =
    utxo.status === "fulfilled"
      ? [...utxo.value.tokens.entries()].map(([category, t]) => ({ category, fungible: t.fungible.toString(), nfts: t.nfts, utxos: t.utxos }))
      : [];
  if (utxo.status === "rejected") warnings.push(`Token holdings unavailable: ${(utxo.reason as Error).message}`);
  if (hist.status === "rejected") warnings.push(`Transaction history unavailable: ${(hist.reason as Error).message}`);

  return { addr, balanceSats, unconfirmedSats, tokens, txCount: hist.status === "fulfilled" ? hist.value.length : 0, warnings };
}

function summarizeTx(view: TxView, addr: AddrInfo): AddrTx {
  const mine = addr.lockingHex;
  const recv = view.outputs.filter((o) => o.lockingHex === mine).reduce((s, o) => s + o.valueSats, 0);
  const sent = view.inputs.filter((i) => i.lockingHex === mine).reduce((s, i) => s + (i.valueSats ?? 0), 0);
  const delta = recv - sent;

  const tok = new Map<string, bigint>();
  for (const o of view.outputs) if (o.lockingHex === mine && o.token) tok.set(o.token.category, (tok.get(o.token.category) ?? 0n) + BigInt(o.token.amount));
  for (const i of view.inputs) if (i.lockingHex === mine && i.token) tok.set(i.token.category, (tok.get(i.token.category) ?? 0n) - BigInt(i.token.amount));
  const tokenDeltas = [...tok.entries()].filter(([, a]) => a !== 0n).map(([category, a]) => ({ category, amount: a.toString() }));

  // mint = genesis (an input spends <category>:0) or more NFTs out than in for a category
  const outCats = new Set(view.outputs.filter((o) => o.token).map((o) => o.token!.category));
  const isMint = [...outCats].some((c) => {
    if (view.inputs.some((i) => i.txid === c && i.vout === 0)) return true;
    const nftOut = view.outputs.filter((o) => o.token?.category === c && o.token.nft).length;
    const nftIn = view.inputs.filter((i) => i.token?.category === c && i.token.nft).length;
    return nftOut > nftIn;
  });

  const type: AddrTx["type"] = isMint
    ? "token mint"
    : tokenDeltas.some((d) => BigInt(d.amount) < 0n)
    ? "token send"
    : tokenDeltas.length
    ? "token receive"
    : delta > 0
    ? "received"
    : delta < 0
    ? "sent"
    : "self";

  return { txid: view.txid, time: view.time, height: view.blockHeight, confirmations: view.confirmations, type, bchDeltaSats: delta, tokenDeltas };
}

/** Newest-first, cursor = offset into the history. */
export async function getAddressTxs(addr: AddrInfo, cursor = 0, limit = 5): Promise<{ txs: AddrTx[]; nextCursor: number | null; total: number }> {
  const hist = (await fx.getHistory(addr.lockingHex)).slice().reverse(); // mempool + newest first
  const page = hist.slice(cursor, cursor + limit);
  const views = await Promise.all(page.map((h) => getTxView(h.tx_hash)));
  const next = cursor + limit < hist.length ? cursor + limit : null;
  return { txs: views.map((v) => summarizeTx(v, addr)), nextCursor: next, total: hist.length };
}
