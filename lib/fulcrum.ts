// Fulcrum / Electrum-cash provider over TLS (server-side only). Used for balances, history and transactions.
import tls from "node:tls";
import { createHash } from "node:crypto";
import { ApiError, NotFoundError } from "./errors";

const servers = () =>
  (process.env.FULCRUM_SERVERS ?? "bch.imaginary.cash:50002,electroncash.de:50002,fulcrum.greyh.at:50002")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [host, port] = s.split(":");
      return { host, port: Number(port || 50002) };
    });

export const fulcrumHosts = () => servers().map((s) => s.host);

// Cloudflare Workers (nodejs_compat): node:tls is polyfilled but does not implement `rejectUnauthorized`.
const IS_WORKER = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

class Conn {
  private buf = "";
  private seq = 0;
  private pending = new Map<number, { res: (v: any) => void; rej: (e: Error) => void }>();
  closed = false;
  constructor(private writeRaw: (s: string) => void, private closeRaw: () => void, readonly host: string) {}
  feed(d: string) {
    this.buf += d;
    let i: number;
    while ((i = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 1);
      if (!line.trim()) continue;
      try {
        const m = JSON.parse(line);
        const p = this.pending.get(m.id);
        if (p) {
          this.pending.delete(m.id);
          if (m.error) p.rej(new Error(typeof m.error === "string" ? m.error : m.error.message ?? JSON.stringify(m.error)));
          else p.res(m.result);
        }
      } catch {
        /* ignore notifications / garbage */
      }
    }
  }
  fail() {
    this.closed = true;
    for (const p of this.pending.values()) p.rej(new Error("Fulcrum connection closed"));
    this.pending.clear();
  }
  close() {
    this.fail();
    try {
      this.closeRaw();
    } catch {
      /* already closed */
    }
  }
  call<T>(method: string, params: unknown[] = []): Promise<T> {
    return new Promise<T>((res, rej) => {
      if (this.closed) return rej(new Error("Fulcrum connection closed"));
      const id = ++this.seq;
      const t = setTimeout(() => {
        this.pending.delete(id);
        rej(new Error("Fulcrum request timed out"));
      }, 20_000);
      this.pending.set(id, {
        res: (v) => (clearTimeout(t), res(v)),
        rej: (e) => (clearTimeout(t), rej(e)),
      });
      try {
        this.writeRaw(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      } catch (e) {
        this.pending.delete(id);
        clearTimeout(t);
        rej(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }
}

async function handshake(c: Conn): Promise<Conn> {
  try {
    await c.call("server.version", ["bch-explorer", "1.4"]);
    return c;
  } catch (e) {
    c.close();
    throw e;
  }
}

function connect(host: string, port: number): Promise<Conn> {
  return new Promise((res, rej) => {
    // Node: public Electrum servers commonly use self-signed certs and this is read-only public data, so skip verification.
    // Workers: node:tls rejects `rejectUnauthorized`/other extras (ERR_OPTION_NOT_IMPLEMENTED), so pass only host/port;
    // the runtime verifies certificates, and servers with invalid certs are skipped in connectAny().
    const s = IS_WORKER ? tls.connect({ host, port }) : tls.connect({ host, port, rejectUnauthorized: false, servername: host });
    const t = setTimeout(() => (s.destroy(), rej(new Error(`${host}: connect timeout`))), 8_000);
    s.once("secureConnect", () => {
      clearTimeout(t);
      if (!IS_WORKER) s.unref();
      s.setEncoding("utf8");
      const c = new Conn((d) => void s.write(d), () => s.destroy(), `${host}:${port}`);
      s.on("data", (d: string) => c.feed(d));
      s.on("close", () => c.fail());
      s.on("error", () => c.fail());
      handshake(c).then(res, rej);
    });
    s.once("error", (e) => (clearTimeout(t), rej(new Error(`${host}: ${e.message}`))));
  });
}

async function connectAny(): Promise<Conn> {
  let last: unknown;
  for (const { host, port } of servers()) {
    try {
      return await connect(host, port);
    } catch (e) {
      last = e;
    }
  }
  throw new ApiError(`No Fulcrum server reachable (${last instanceof Error ? last.message : "unknown"})`);
}

const g = globalThis as unknown as { __fulcrum?: Promise<Conn> };

async function getConn(): Promise<Conn> {
  if (g.__fulcrum) {
    try {
      const c = await g.__fulcrum;
      if (!c.closed) return c;
    } catch {
      /* fall through to reconnect */
    }
  }
  g.__fulcrum = connectAny();
  g.__fulcrum.catch(() => (g.__fulcrum = undefined));
  return g.__fulcrum;
}

const mapErr = (e: unknown) => {
  const msg = e instanceof Error ? e.message : String(e);
  if (/No such mempool or blockchain transaction|not found/i.test(msg)) return new NotFoundError("Transaction not found");
  return e;
};

async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
  if (IS_WORKER) {
    // Workers cannot reuse sockets across requests, so use a short-lived connection per call.
    const c = await connectAny();
    try {
      return await c.call<T>(method, params);
    } catch (e) {
      throw mapErr(e);
    } finally {
      c.close();
    }
  }
  try {
    return await (await getConn()).call<T>(method, params);
  } catch (e) {
    const err = mapErr(e);
    if (err instanceof NotFoundError) throw err;
    if (/closed|timed out/i.test(err instanceof Error ? err.message : String(err))) {
      g.__fulcrum = undefined; // retry once on a fresh connection
      return await (await getConn()).call<T>(method, params);
    }
    throw err;
  }
}

export const scriptHash = (lockingHex: string) =>
  createHash("sha256").update(Buffer.from(lockingHex, "hex")).digest().reverse().toString("hex");

const memo = new Map<string, { t: number; v: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v as T;
  const v = await fn();
  memo.set(key, { t: Date.now(), v });
  if (memo.size > 3000) memo.delete(memo.keys().next().value as string);
  return v;
}

export const getTip = () =>
  cached("tip", 20_000, async () => (await rpc<{ height: number }>("blockchain.headers.subscribe")).height);

export const getBalance = (lockingHex: string) =>
  rpc<{ confirmed: number; unconfirmed: number }>("blockchain.scripthash.get_balance", [scriptHash(lockingHex)]);

/** Token UTXOs must be requested: clients that negotiate protocol 1.4 get "exclude_tokens" by default. */
export const listUnspent = (lockingHex: string) =>
  rpc<{ value: number; token_data?: { amount?: string; category: string; nft?: unknown } }[]>("blockchain.scripthash.listunspent", [scriptHash(lockingHex), "include_tokens"]);

/** Non-null while the output is unspent (Fulcrum 1.x); null/error otherwise. */
export const getUtxoInfo = (txid: string, n: number) =>
  rpc<{ confirmed_height?: number } | null>("blockchain.utxo.get_info", [txid, n]).catch(() => null);

export const getHistory = (lockingHex: string) =>
  cached(`h:${lockingHex}`, 15_000, () =>
    rpc<{ tx_hash: string; height: number }[]>("blockchain.scripthash.get_history", [scriptHash(lockingHex)])
  );

/** Verbose (decoded) transaction as returned by the node behind Fulcrum. Confirmed txs are cached. */
export async function getRawTxVerbose(txid: string): Promise<any> {
  const hit = memo.get(`tx:${txid}`);
  if (hit) return hit.v;
  const tx = await rpc<any>("blockchain.transaction.get", [txid, true]);
  if (tx?.confirmations > 0) memo.set(`tx:${txid}`, { t: Date.now(), v: tx });
  return tx;
}
