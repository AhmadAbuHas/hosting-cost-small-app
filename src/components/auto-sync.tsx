"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { syncNow } from "@/app/actions";

/** When a period is due to lock (or an invoice just arrived), lock it in the background once. */
export function AutoSync({ needed }: { needed: boolean }) {
  const router = useRouter();
  const ran = useRef(false);
  useEffect(() => {
    if (!needed || ran.current) return;
    ran.current = true;
    syncNow().then((res) => {
      if (res.ok) router.refresh();
    });
  }, [needed, router]);
  return null;
}
