import Link from "next/link";

import { PROGRAM_ID, REPO_URL, explorerProgram } from "@/lib/config";
import { shortAddress } from "@/lib/format";

export function Chrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line/70 bg-ink/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="font-display text-lg tracking-tight">Imali</span>
            <span className="hidden font-mono text-[0.6rem] uppercase tracking-[0.14em] text-muted sm:inline">
              rotating savings, enforced
            </span>
          </Link>
          <nav className="flex items-center gap-4 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-muted">
            <a href={explorerProgram()} target="_blank" rel="noreferrer" className="hover:text-sand">
              {shortAddress(PROGRAM_ID, 4)}
            </a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:text-sand">
              source
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-24 pt-10 sm:px-6">{children}</main>

      <footer className="border-t border-line/70">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-8 font-mono text-[0.62rem] leading-relaxed text-muted sm:px-6">
          <span>
            Program{" "}
            <a href={explorerProgram()} target="_blank" rel="noreferrer" className="text-sand underline decoration-line-2 underline-offset-4">
              {PROGRAM_ID}
            </a>{" "}
            on devnet.
          </span>
          <span>
            Written for dev3pack 2026. MIT licensed.{" "}
            <a href={`${REPO_URL}/blob/main/EVALUATION.md`} target="_blank" rel="noreferrer" className="underline decoration-line-2 underline-offset-4 hover:text-sand">
              evidence map
            </a>
            {" · "}
            <a href={`${REPO_URL}/blob/main/PLAN.md`} target="_blank" rel="noreferrer" className="underline decoration-line-2 underline-offset-4 hover:text-sand">
              plan
            </a>
          </span>
        </div>
      </footer>
    </>
  );
}
