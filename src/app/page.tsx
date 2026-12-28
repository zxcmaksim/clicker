import { ClickerGame } from "@/components/clicker-game";
import { Logo } from "@/components/logo";
import { Weather } from "@/components/weather";

export default function IndexPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Weather />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <ClickerGame />
      </main>

      <footer className="mb-4 flex items-center justify-center">
        <div className="flex items-center rounded-xl bg-neutral-900 px-4 py-2 text-neutral-100">
          <Logo className="h-5 w-auto" />
        </div>
      </footer>
    </div>
  );
}
