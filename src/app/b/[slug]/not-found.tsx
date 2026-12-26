import Link from "next/link";

export default function BillNotFound() {
  return (
    <div className="flex flex-col items-center py-16 text-center">
      <h1 className="text-xl font-semibold">We couldn&apos;t find that bill</h1>
      <p className="mt-2 max-w-xs text-zinc-600 dark:text-zinc-400">
        The link might be mistyped, or the bill was deleted. Check the link with whoever sent it.
      </p>
      <Link
        href="/"
        className="mt-6 flex h-11 items-center rounded-lg bg-emerald-700 px-5 font-semibold text-white hover:bg-emerald-800"
      >
        Start a new bill
      </Link>
    </div>
  );
}
