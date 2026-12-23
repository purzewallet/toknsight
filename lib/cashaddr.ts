// Minimal CashAddr implementation (mainnet) with CashTokens-aware address types.
// type bits: 0 = P2PKH, 1 = P2SH, 2 = P2PKH + tokens (q→z), 3 = P2SH + tokens (p→r)
import type { AddrInfo, ScriptKind } from "./types";

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const PREFIX = "bitcoincash";

export const hexToBytes = (hex: string): number[] => (hex.match(/../g) ?? []).map((b) => parseInt(b, 16));
export const bytesToHex = (b: number[]): string => b.map((x) => x.toString(16).padStart(2, "0")).join("");

function polymod(v: number[]): bigint {
  const G = [0x98f2bc8e61n, 0x79b76d99e2n, 0xf33e5fb3c4n, 0xae2eabe2a8n, 0x1e4f43e470n];
  let c = 1n;
  for (const d of v) {
    const c0 = c >> 35n;
    c = ((c & 0x07ffffffffn) << 5n) ^ BigInt(d);
    for (let i = 0; i < 5; i++) if ((c0 >> BigInt(i)) & 1n) c ^= G[i];
  }
  return c ^ 1n;
}

function convertBits(data: number[], from: number, to: number, pad: boolean): number[] {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  const max = (1 << to) - 1;
  for (const v of data) {
    acc = (acc << from) | v;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & max);
    }
    acc &= (1 << bits) - 1;
  }
  if (pad && bits > 0) out.push((acc << (to - bits)) & max);
  return out;
}

const prefixData = () => [...PREFIX].map((c) => c.charCodeAt(0) & 31).concat(0);

function encode(type: number, hash: number[]): string {
  const size = hash.length === 20 ? 0 : 3; // 160 / 256 bit
  const payload = convertBits([(type << 3) | size, ...hash], 8, 5, true);
  const cs = polymod([...prefixData(), ...payload, 0, 0, 0, 0, 0, 0, 0, 0]);
  const sum: number[] = [];
  for (let i = 7; i >= 0; i--) sum.push(Number((cs >> BigInt(5 * i)) & 31n));
  return `${PREFIX}:${[...payload, ...sum].map((d) => CHARSET[d]).join("")}`;
}

function decode(input: string): { type: number; hash: number[] } | null {
  const s = input.trim().toLowerCase();
  const [prefix, body] = s.includes(":") ? (s.split(":") as [string, string]) : [PREFIX, s];
  if (prefix !== PREFIX || !body || body.length < 9) return null;
  const data: number[] = [];
  for (const c of body) {
    const i = CHARSET.indexOf(c);
    if (i < 0) return null;
    data.push(i);
  }
  if (polymod([...prefixData(), ...data]) !== 0n) return null;
  const bytes = convertBits(data.slice(0, -8), 5, 8, false);
  const version = bytes[0];
  const hash = bytes.slice(1);
  const size = version & 7;
  if (hash.length !== (size === 0 ? 20 : size === 3 ? 32 : -1)) return null;
  return { type: version >> 3, hash };
}

function build(kind: ScriptKind, lockingHex: string, type: number, hash: number[]): AddrInfo {
  return { kind, lockingHex, cashAddr: encode(type, hash), tokenAddr: encode(type + 2, hash) };
}

/** Standard locking bytecode (hex) → both address forms. Null for non-standard scripts. */
export function lockingToAddress(hex: string): AddrInfo | null {
  const h = hex.toLowerCase();
  if (/^76a914[0-9a-f]{40}88ac$/.test(h)) return build("p2pkh", h, 0, hexToBytes(h.slice(6, 46)));
  if (/^a914[0-9a-f]{40}87$/.test(h)) return build("p2sh20", h, 1, hexToBytes(h.slice(4, 44)));
  if (/^aa20[0-9a-f]{64}87$/.test(h)) return build("p2sh32", h, 1, hexToBytes(h.slice(4, 68)));
  return null;
}

export function scriptKind(hex: string): ScriptKind {
  return lockingToAddress(hex)?.kind ?? "other";
}

/** Accepts bitcoincash:q…, bitcoincash:z… (token-aware) or the bare payload. */
export function parseAddress(input: string): AddrInfo | null {
  const d = decode(input);
  if (!d) return null;
  const isTokenType = d.type === 2 || d.type === 3;
  const isP2sh = d.type === 1 || d.type === 3;
  if (d.type > 3) return null;
  const hex = bytesToHex(d.hash);
  if (!isP2sh) return d.hash.length === 20 ? lockingToAddress(`76a914${hex}88ac`) : null;
  void isTokenType;
  return lockingToAddress(d.hash.length === 20 ? `a914${hex}87` : `aa20${hex}87`);
}
