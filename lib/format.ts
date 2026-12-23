export const shortHash = (h: string, n = 8) => (h.length > 2 * n + 1 ? `${h.slice(0, n)}…${h.slice(-n)}` : h);

export const shortAddr = (a: string) => {
  const b = a.includes(":") ? a.split(":")[1] : a;
  return b.length > 22 ? `${b.slice(0, 10)}…${b.slice(-8)}` : b;
};

export function formatUnits(v: string | bigint, decimals: number, maxFrac = decimals): string {
  let n = BigInt(v);
  const neg = n < 0n;
  if (neg) n = -n;
  const base = 10n ** BigInt(decimals);
  const whole = n / base;
  let frac = decimals > 0 ? (n % base).toString().padStart(decimals, "0").replace(/0+$/, "") : "";
  if (frac.length > maxFrac) frac = frac.slice(0, maxFrac).replace(/0+$/, "");
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + w + (frac ? "." + frac : "");
}

export const formatBch = (sats: number) => formatUnits(BigInt(Math.trunc(sats)), 8);

export const formatUsd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export function formatDate(ts?: number | null): string {
  if (!ts) return "—";
  return new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export const pct = (part: bigint, total: bigint): number =>
  total === 0n ? 0 : Number((part * 1_000_000n) / total) / 10_000;
