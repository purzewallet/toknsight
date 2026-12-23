import Link from "next/link";
import { faCoins, faWallet, faArrowRightArrowLeft, faBars } from "@fortawesome/free-solid-svg-icons";
import Icon from "./Icon";
import SearchBar from "./SearchBar";
import ThemeToggle from "./ThemeToggle";

export default function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-violet-100 bg-white/90 backdrop-blur dark:border-violet-900/60 dark:bg-purze-950/90">
      <div className="mx-auto max-w-6xl sm:hidden">
        <div className="border-b border-violet-100 px-2 py-2 dark:border-violet-900/50">
          <SearchBar />
        </div>
        <div className="flex items-center justify-between px-3 py-2">
          <Link href="/" className="flex items-center gap-2 font-semibold" aria-label="ToknSight home">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-purze"><Icon icon={faCoins} /></span>
            <span>ToknSight</span>
          </Link>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <details className="group relative">
              <summary className="grid h-10 w-10 cursor-pointer list-none place-items-center rounded-md text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden" aria-label="Open navigation">
                <Icon icon={faBars} />
              </summary>
              <nav className="absolute right-0 top-full z-30 mt-1 w-40 rounded-xl border border-violet-200 bg-white p-1 shadow-purze dark:border-violet-800 dark:bg-slate-900" aria-label="Main">
                <Link className="flex items-center rounded-md px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" href="/#token"><Icon icon={faCoins} className="mr-2 text-bch" />Token</Link>
                <Link className="flex items-center rounded-md px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" href="/#wallet"><Icon icon={faWallet} className="mr-2 text-bch" />Wallet</Link>
                <Link className="flex items-center rounded-md px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" href="/#tx"><Icon icon={faArrowRightArrowLeft} className="mr-2 text-bch" />Transaction</Link>
              </nav>
            </details>
          </div>
        </div>
      </div>
      <div className="hidden sm:block">
        <div className="border-b border-violet-100 bg-violet-50/70 dark:border-violet-900/50 dark:bg-purze-950">
          <div className="mx-auto max-w-6xl px-4 py-2">
            <SearchBar />
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl items-center gap-x-6 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold" aria-label="ToknSight home">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-purze"><Icon icon={faCoins} /></span>
            <span>ToknSight</span>
          </Link>
          <nav className="flex gap-5 text-sm" aria-label="Main">
            <Link className="hover:text-violet-700 dark:hover:text-violet-300" href="/#token"><Icon icon={faCoins} className="mr-1 text-bch" />Tokens</Link>
            <Link className="hover:text-violet-700 dark:hover:text-violet-300" href="/#wallet"><Icon icon={faWallet} className="mr-1 text-bch" />Wallets</Link>
            <Link className="hover:text-violet-700 dark:hover:text-violet-300" href="/#tx"><Icon icon={faArrowRightArrowLeft} className="mr-1 text-bch" />Transactions</Link>
          </nav>
          <div className="ml-auto"><ThemeToggle /></div>
        </div>
      </div>
    </header>
  );
}
