import { CreateBillForm } from "./create-bill-form";
import { YourBills } from "./your-bills";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 bg-surface px-5 pb-16 pt-4">
      <header className="mb-8 flex flex-col gap-3">
        <p className="text-base font-semibold text-ink">splicd</p>
        <h1 className="text-[28px] font-medium leading-tight text-ink text-balance">Split the bill by what everyone had</h1>
        <p className="text-ink-2">Add the items, share the link, and everyone taps what they had. No sign-up.</p>
      </header>
      <YourBills />
      <CreateBillForm />
    </main>
  );
}
