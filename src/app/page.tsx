import { CreateBillForm } from "./create-bill-form";
import { YourBills } from "./your-bills";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 bg-surface px-5 pb-16 pt-4">
      <header className="mb-8 flex h-11 items-center">
        <p className="text-lg font-bold tracking-tight text-ink">splicd</p>
      </header>
      <YourBills />
      <CreateBillForm />
    </main>
  );
}
