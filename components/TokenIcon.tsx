/* eslint-disable @next/next/no-img-element */
export default function TokenIcon({ src, label, size = 40 }: { src?: string; label?: string; size?: number }) {
  const initials = (label ?? "?").slice(0, 2).toUpperCase();
  return src ? (
    <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full bg-slate-100 object-cover dark:bg-slate-800" style={{ width: size, height: size }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-full bg-slate-200 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300" style={{ width: size, height: size }}>
      {initials}
    </span>
  );
}
