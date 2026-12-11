"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowClockwise } from "@phosphor-icons/react";
import { refreshData } from "@/app/actions";
import { buttonClass, cx } from "./ui";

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
          await refreshData();
          router.refresh();
        })
      }
    >
      <ArrowClockwise size={20} className={cx(pending && "animate-spin")} />
    </button>
  );
}
