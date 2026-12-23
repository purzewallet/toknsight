"use client";

import QRCode from "qrcode";
import { useRef, useState } from "react";
import { faCopy, faHeart, faXmark } from "@fortawesome/free-solid-svg-icons";
import Icon from "./Icon";

const ADDRESSES = {
  bch: "bitcoincash:qzpqd03t44jxhurupha9s2px0pv0ztpgcgardzcfkm",
  token: "bitcoincash:zzpqd03t44jxhurupha9s2px0pv0ztpgcg6f7uk0fg",
} as const;

type AddressType = keyof typeof ADDRESSES;

export default function DonationModal() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState<AddressType>("bch");
  const [qr, setQr] = useState<Record<AddressType, string>>({ bch: "", token: "" });
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function openDialog() {
    dialogRef.current?.showModal();
    if (qr.bch && qr.token) return;
    try {
      const [bch, token] = await Promise.all([
        QRCode.toDataURL(ADDRESSES.bch, { margin: 1, width: 320 }),
        QRCode.toDataURL(ADDRESSES.token, { margin: 1, width: 320 }),
      ]);
      setQr({ bch, token });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate donation QR codes.");
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(ADDRESSES[type]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not copy the donation address.");
    }
  }

  return (
    <>
      <button type="button" className="btn-ghost inline-flex items-center gap-2" onClick={openDialog}>
        <Icon icon={faHeart} className="text-violet-500" />
        Support ToknSight
      </button>
      <dialog
        ref={dialogRef}
        className="fixed !inset-x-0 !bottom-0 !top-auto m-0 max-h-[90dvh] w-full max-w-none rounded-t-2xl border-x-0 border-b-0 border-t border-violet-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/70 dark:border-violet-800 dark:bg-slate-900 dark:text-slate-100 sm:!inset-auto sm:m-auto sm:w-[calc(100%-1rem)] sm:max-w-md sm:rounded-2xl sm:border"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialogRef.current?.close();
        }}
      >
        <div className="max-h-[90dvh] overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-600 dark:text-violet-300">Support ToknSight</p>
              <h2 className="mt-1 text-xl font-semibold">Help keep the explorer running</h2>
            </div>
            <button type="button" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-violet-50 dark:hover:bg-violet-950" aria-label="Close donation dialog" onClick={() => dialogRef.current?.close()}>
              <Icon icon={faXmark} />
            </button>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Choose the address format that matches your wallet.</p>

          <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-violet-100 p-1 dark:bg-violet-950">
            <button type="button" className={`rounded-md px-2 py-2 text-xs font-semibold ${type === "bch" ? "bg-white text-violet-700 shadow dark:bg-violet-800 dark:text-white" : "text-violet-700 dark:text-violet-200"}`} onClick={() => setType("bch")}>
              BCH address
            </button>
            <button type="button" className={`rounded-md px-2 py-2 text-xs font-semibold ${type === "token" ? "bg-white text-violet-700 shadow dark:bg-violet-800 dark:text-white" : "text-violet-700 dark:text-violet-200"}`} onClick={() => setType("token")}>
              CashToken address
            </button>
          </div>

          <div className="mt-4 flex justify-center">
            {qr[type] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr[type]} alt={`QR code for the ${type === "bch" ? "BCH" : "CashToken-aware"} donation address`} width={176} height={176} className="h-44 w-44 rounded-xl bg-white p-2" />
            ) : (
              <div className="skeleton h-44 w-44" aria-label="Generating QR code" />
            )}
          </div>

          <div className="mt-4 rounded-lg border border-violet-100 bg-violet-50/70 p-2 dark:border-violet-900/50 dark:bg-violet-950/40">
            <div className="mono text-xs">{ADDRESSES[type]}</div>
          </div>
          <button type="button" className="btn mt-3 w-full" onClick={copyAddress}>
            <Icon icon={faCopy} className="mr-2" />
            {copied ? "Copied" : `Copy ${type === "bch" ? "BCH" : "CashToken"} address`}
          </button>
          {error && <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Both addresses point to the same ToknSight donation wallet.</p>
        </div>
      </dialog>
    </>
  );
}
