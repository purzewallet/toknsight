import DonationModal from "./DonationModal";

export default function Footer() {
  return (
    <footer className="mt-8 border-t border-violet-100 py-4 text-xs text-slate-500 dark:border-violet-900/50 dark:text-slate-400">
      <div className="mx-auto max-w-6xl px-2 sm:px-4">
        <details className="group rounded-xl border border-violet-100 bg-white/70 px-3 py-2 shadow-purze dark:border-violet-900/50 dark:bg-slate-900/70">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-slate-700 dark:text-slate-200 [&::-webkit-details-marker]:hidden">
            <span>Data &amp; reliability</span>
            <span aria-hidden="true" className="text-violet-500 group-open:rotate-180">⌄</span>
          </summary>
          <div className="mt-2 border-t border-violet-100 pt-2 dark:border-violet-900/50">
            <p>ToknSight shows live Bitcoin Cash network data. Balances and transaction history come from public BCH services; token names, symbols and metadata come from token registries.</p>
            <p className="mt-1">Prices are market estimates and may be delayed. Information is provided for exploration and is not financial advice.</p>
            <a className="link mt-2 inline-block" href="/status">View service status</a>
          </div>
        </details>
        <div className="mt-3 flex justify-center">
          <DonationModal />
        </div>
      </div>
    </footer>
  );
}
