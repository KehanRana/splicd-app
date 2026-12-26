import { CreateBillForm } from "./create-bill-form";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-12 pt-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">splicd</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Add the items, share the link, and everyone taps what they had. No sign-up.
        </p>
      </header>
      <CreateBillForm />
    </main>
  );
}
