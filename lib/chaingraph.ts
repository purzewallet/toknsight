// Chaingraph (GraphQL) provider: token genesis/authchain, holders, token UTXOs.
import { ApiError } from "./errors";
import { lockingToAddress, scriptKind } from "./cashaddr";
import type { Holder, HoldersResult } from "./types";

const urls = () =>
  (process.env.CHAINGRAPH_URLS ?? "https://gql.chaingraph.pat.mn/v1/graphql,https://demo.chaingraph.cash/v1/graphql")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const chaingraphHosts = () => urls().map((u) => new URL(u).host);

export async function gql<T>(query: string, variables: Record<string, unknown> = {}, revalidate = 60): Promise<T> {
  const failures: string[] = [];
  for (const url of urls()) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query, variables }),
        next: { revalidate },
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (j.errors?.length) throw new Error(j.errors[0].message);
      return j.data as T;
    } catch (e) {
      failures.push(`${new URL(url).host}: ${e instanceof Error ? e.message : e}`);
    }
  }
  throw new ApiError(`Chaingraph request failed (${failures.join("; ")})`);
}

export const bytea = (hex: string) => "\\x" + hex;
export const unbytea = (s: string) => s.replace(/^\\x/, "");

export function authchainMaxSteps(): number {
  const configured = Number(process.env.AUTHCHAIN_MAX_STEPS ?? 250);
  return Number.isInteger(configured) && configured >= 2 ? Math.min(configured, 1000) : 250;
}

export function toBig(v: unknown): bigint {
  if (v == null) return 0n;
  if (typeof v === "number") return BigInt(Math.trunc(v));
  const s = String(v).split(".")[0];
  return /^-?\d+$/.test(s) ? BigInt(s) : 0n;
}

/* ---------- transactions & authchain ---------- */

export interface RawOut {
  output_index: string | number;
  locking_bytecode: string;
  value_satoshis: string | number;
  token_category: string | null;
  fungible_token_amount: string | number | null;
  nonfungible_token_capability: string | null;
  nonfungible_token_commitment: string | null;
}
export interface RawTx {
  hash: string;
  block_inclusions: { block: { height: string | number; timestamp: string | number } }[];
  outputs: RawOut[];
}

export interface TxWithInputs extends RawTx {
  size_bytes: string | number;
  inputs: {
    outpoint_transaction_hash: string;
    outpoint_index: string | number;
    /** The output being spent. Null for coinbase inputs or if the parent is not indexed. */
    outpoint: RawOut | null;
  }[];
}

const OUTPUT_FIELDS = `output_index locking_bytecode value_satoshis token_category fungible_token_amount
  nonfungible_token_capability nonfungible_token_commitment`;

const TX_FIELDS = `hash
  block_inclusions { block { height timestamp } }
  outputs(order_by: {output_index: asc}) {
    ${OUTPUT_FIELDS}
  }`;

const TX_Q = `query($hash: bytea!) { transaction(where: {hash: {_eq: $hash}}, limit: 1) { ${TX_FIELDS} } }`;
const SPENDER_Q = `query($hash: bytea!, $idx: bigint!) {
  input(where: {outpoint_transaction_hash: {_eq: $hash}, outpoint_index: {_eq: $idx}}, limit: 1) {
    transaction { ${TX_FIELDS} }
  }
}`;

export async function getRawTx(hex: string): Promise<RawTx | null> {
  const d = await gql<{ transaction: RawTx[] }>(TX_Q, { hash: bytea(hex) }, 300);
  return d.transaction[0] ?? null;
}

/** A transaction, its inputs in transaction order and every output they spend, in one request. */
export async function getTxWithInputs(hex: string): Promise<TxWithInputs | null> {
  const d = await gql<{ transaction: TxWithInputs[] }>(
    `query($hash: bytea!) {
      transaction(where: {hash: {_eq: $hash}}, limit: 1) {
        ${TX_FIELDS}
        size_bytes
        inputs(order_by: {input_index: asc}) {
          outpoint_transaction_hash outpoint_index
          outpoint { ${OUTPUT_FIELDS} }
        }
      }
    }`,
    { hash: bytea(hex) },
    // Short cache: the result carries block inclusion, which changes when a pending tx confirms.
    30
  );
  return d.transaction[0] ?? null;
}

export interface LatestBlockSummary {
  height: number;
  timestamp: number;
  transactions: { hash: string; valueSats: string }[];
}

export async function getLatestBlockSummary(): Promise<LatestBlockSummary | null> {
  const d = await gql<{ block: { height: string | number; timestamp: string | number; transactions: { transaction: { hash: string; outputs: { value_satoshis: string | number }[] } }[] }[] }>(
    `query {
      block(order_by: {height: desc}, limit: 1) {
        height timestamp
        transactions(limit: 5, order_by: {transaction_index: asc}) {
          transaction { hash outputs(limit: 1) { value_satoshis } }
        }
      }
    }`,
    {},
    20
  );
  const block = d.block[0];
  if (!block) return null;
  return {
    height: Number(block.height),
    timestamp: Number(block.timestamp),
    transactions: block.transactions.map(({ transaction }) => ({
      hash: unbytea(transaction.hash),
      valueSats: toBig(transaction.outputs[0]?.value_satoshis).toString(),
    })),
  };
}

/** Walks output #0 spends from the authbase (tx whose hash == category). steps[0] = authbase, steps[1] = genesis. */
export async function walkAuthchain(category: string, max = authchainMaxSteps()): Promise<{ steps: RawTx[]; truncated: boolean }> {
  const base = await getRawTx(category);
  if (!base) return { steps: [], truncated: false };
  const steps: RawTx[] = [base];
  let truncated = false;
  while (true) {
    if (steps.length >= max) {
      truncated = true;
      break;
    }
    const cur = steps[steps.length - 1];
    const d = await gql<{ input: { transaction: RawTx }[] }>(SPENDER_Q, { hash: bytea(cur.hash.replace(/^\\x/, "")), idx: 0 }, 120);
    const next = d.input[0]?.transaction;
    if (!next) break;
    steps.push(next);
  }
  return { steps, truncated };
}

export async function isTokenCategory(hex: string): Promise<boolean> {
  const d = await gql<{ output: { transaction_hash: string }[] }>(
    `query($c: bytea!) { output(where: {token_category: {_eq: $c}}, limit: 1) { transaction_hash } }`,
    { c: bytea(hex) },
    300
  );
  return d.output.length > 0;
}

/* ---------- holders ---------- */

const HOLDERS_Q = `query($cat: bytea!, $limit: Int!, $offset: Int!) {
  output(
    where: {token_category: {_eq: $cat}, fungible_token_amount: {_gt: 0}, _not: {spent_by: {}}},
    order_by: [{transaction_hash: asc}, {output_index: asc}], limit: $limit, offset: $offset
  ) { locking_bytecode fungible_token_amount }
}`;

export async function fetchHolders(category: string): Promise<HoldersResult> {
  const PAGE = 2000;
  const MAX_PAGES = 40;
  const map = new Map<string, { amt: bigint; n: number }>();
  let total = 0n;
  let count = 0;
  let truncated = false;
  for (let p = 0; p < MAX_PAGES; p++) {
    const d = await gql<{ output: { locking_bytecode: string; fungible_token_amount: string | number }[] }>(
      HOLDERS_Q,
      { cat: bytea(category), limit: PAGE, offset: p * PAGE },
      120
    );
    for (const o of d.output) {
      const lock = unbytea(o.locking_bytecode);
      const a = toBig(o.fungible_token_amount);
      const e = map.get(lock) ?? { amt: 0n, n: 0 };
      e.amt += a;
      e.n += 1;
      map.set(lock, e);
      total += a;
      count += 1;
    }
    if (d.output.length < PAGE) break;
    if (p === MAX_PAGES - 1) truncated = true;
  }
  const holders: Holder[] = [...map.entries()]
    .sort((a, b) => (a[1].amt === b[1].amt ? 0 : a[1].amt > b[1].amt ? -1 : 1))
    .map(([lock, e]) => ({
      lockingHex: lock,
      address: lockingToAddress(lock)?.cashAddr ?? "",
      kind: scriptKind(lock),
      balance: e.amt.toString(),
      utxos: e.n,
    }));
  return { holders, circulating: total.toString(), utxoCount: count, truncated };
}

/* ---------- address token holdings ---------- */

const UTXO_Q = `query($lock: bytea!, $limit: Int!, $offset: Int!) {
  output(
    where: {locking_bytecode: {_eq: $lock}, _not: {spent_by: {}}},
    order_by: [{transaction_hash: asc}, {output_index: asc}], limit: $limit, offset: $offset
  ) { value_satoshis token_category fungible_token_amount nonfungible_token_capability }
}`;

export async function fetchAddressUtxos(lockingHex: string) {
  const PAGE = 2000;
  let bch = 0n;
  const tokens = new Map<string, { fungible: bigint; nfts: number; utxos: number }>();
  for (let p = 0; p < 10; p++) {
    const d = await gql<{ output: { value_satoshis: string | number; token_category: string | null; fungible_token_amount: string | number | null; nonfungible_token_capability: string | null }[] }>(
      UTXO_Q,
      { lock: bytea(lockingHex), limit: PAGE, offset: p * PAGE },
      30
    );
    for (const o of d.output) {
      bch += toBig(o.value_satoshis);
      if (o.token_category) {
        const c = unbytea(o.token_category);
        const e = tokens.get(c) ?? { fungible: 0n, nfts: 0, utxos: 0 };
        e.fungible += toBig(o.fungible_token_amount);
        if (o.nonfungible_token_capability) e.nfts += 1;
        e.utxos += 1;
        tokens.set(c, e);
      }
    }
    if (d.output.length < PAGE) break;
  }
  return { bchSats: Number(bch), tokens };
}

