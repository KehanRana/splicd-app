import Link from "next/link";
import { primaryButtonClass } from "@/app/styles";

export default function BillNotFound() {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <h1 className="text-xl font-medium text-ink">We couldn&apos;t find that bill</h1>
      <p className="max-w-xs text-ink-2">
        The link might be mistyped, or the bill was deleted. Check the link with whoever sent it.
      </p>
      <Link href="/" className={`${primaryButtonClass} mt-3 px-5`}>
        Start a new bill
      </Link>
    </div>
  );
}
