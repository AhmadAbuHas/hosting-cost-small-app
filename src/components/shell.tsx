import Link from "next/link";
import type { ReactNode } from "react";
import { GearSix } from "@phosphor-icons/react/ssr";
import { RefreshButton } from "./refresh-button";
import { Mark, buttonClass } from "./ui";

/** Page frame: slim header (mark, refresh, settings) and a centred reading column. */
export function Shell({ children, actions = true }: { children: ReactNode; actions?: boolean }) {
  return (
    <div className="safe-top mx-auto w-full max-w-5xl px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 rounded-xl pr-2 text-[15px] font-semibold tracking-tight">
          <Mark />
          Hosting
        </Link>
        {actions ? (
          <nav className="flex items-center gap-1">
            <RefreshButton />
            <Link href="/settings" className={buttonClass.icon} aria-label="Settings">
              <GearSix size={20} />
            </Link>
          </nav>
        ) : null}
      </header>
      <main className="safe-bottom pt-4 pb-10">{children}</main>
    </div>
  );
}
