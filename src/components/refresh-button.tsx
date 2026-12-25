"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowClockwise } from "@phosphor-icons/react";
import { requestRefresh } from "./live-status";
import { buttonClass, cx } from "./ui";

/** Asks Railway right away. The numbers on screen stay until new ones arrive. */
export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={buttonClass.icon}
      aria-label="Refresh numbers from Railway"
      title="Refresh numbers from Railway"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await requestRefresh(true);
          router.refresh();
        })
      }
    >
      <ArrowClockwise size={20} className={cx(pending && "motion-safe:animate-spin")} />
    </button>
  );
}
