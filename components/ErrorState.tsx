import Link from "next/link";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import Icon from "./Icon";

export default function ErrorState({ title, message, hint }: { title: string; message: string; hint?: string }) {
  return (
    <div className="card border-rose-200 dark:border-rose-900" role="alert">
      <h1 className="text-lg font-semibold text-rose-700 dark:text-rose-300"><Icon icon={faTriangleExclamation} className="mr-2" />{title}</h1>
      <p className="mt-1 break-words text-sm">{message}</p>
      {hint && <p className="muted mt-2">{hint}</p>}
      <Link href="/" className="link mt-3 inline-block text-sm">Back to search</Link>
    </div>
  );
}
