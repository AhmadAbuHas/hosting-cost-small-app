"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowClockwise, CloudCheck, Hourglass, WarningCircle } from "@phosphor-icons/react";
import { timeAgo, timeUntil } from "@/lib/format";
import type { LiveStatus } from "@/lib/live";
import type { RefreshOutcome } from "@/lib/refresh";
import { buttonClass, cx } from "./ui";

/** Background tries per page view, so a stubborn error never turns into a loop. */
const MAX_ATTEMPTS = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function requestRefresh(force: boolean): Promise<RefreshOutcome> {
  try {
    const res = await fetch("/api/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force }),
    });
    const out = (await res.json().catch(() => null)) as RefreshOutcome | null;
    return out ?? { status: "error", error: `The app answered ${res.status}.` };
  } catch {
    return { status: "error", error: "No connection." };
  }
}

function later(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) > Date.parse(b) ? a : b;
}

type State = "idle" | "updating" | "blocked" | "failed";

/**
 * Pages render from the numbers saved in the sheet. When those are old (or a period is due to
 * lock), this asks the server for one refresh in the background and re-renders when it is done.
 */
function useLiveRefresh(live: LiveStatus) {
  const router = useRouter();
  const due = live.stale || live.needsLock;
  const [updating, setUpdating] = useState(due && !live.blockedUntil);
  const [error, setError] = useState<string | null>(null);
  const [retryAt, setRetryAt] = useState<string | null>(null);
  // Starts at the server's clock so the first render matches the HTML it hydrates.
  const [now, setNow] = useState(() => Date.parse(live.checkedAt));
  const attempts = useRef(0);

  const run = useCallback(
    async (force: boolean) => {
      attempts.current += 1;
      const out = await requestRefresh(force);
      // Another tab or the daily job is refreshing: give it time, then show its numbers.
      if (out.status === "busy") await sleep(20_000);
      setRetryAt(out.status === "blocked" ? out.retryAt : null);
      setError(out.status === "error" ? out.error : null);
      setUpdating(false);
      setNow(Date.now());
      router.refresh();
    },
    [router],
  );

  useEffect(() => {
    if (!due || live.blockedUntil || attempts.current > 0) return;
    void run(live.needsLock);
  }, [due, live.blockedUntil, live.needsLock, run]);

  // Railway asked us to wait: try once more when the wait is over, if the page is still open.
  const blockedUntil = later(retryAt, live.blockedUntil);
  useEffect(() => {
    if (!due || !blockedUntil || attempts.current >= MAX_ATTEMPTS) return;
    const timer = setTimeout(
      () => {
        setUpdating(true);
        void run(true);
      },
      Math.max(Date.parse(blockedUntil) - Date.now() + 3_000, 1_000),
    );
    return () => clearTimeout(timer);
  }, [blockedUntil, due, run]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const retry = useCallback(() => {
    setUpdating(true);
    void run(true);
  }, [run]);

  const blocked = blockedUntil !== null && Date.parse(blockedUntil) > now;
  const state: State = updating ? "updating" : blocked ? "blocked" : error ? "failed" : "idle";
  return { state, now, blockedUntil, error, retry };
}

/** One quiet line under the numbers: how old they are, or why they could not be updated. */
export function LiveStatusLine({ live, className }: { live: LiveStatus; className?: string }) {
  const { state, now, blockedUntil, retry } = useLiveRefresh(live);
  const age = live.fetchedAt ? timeAgo(live.fetchedAt, now) : null;

  let icon = <CloudCheck size={15} className="shrink-0 text-faint" />;
  let text = age ? `Updated ${age}` : "Not updated yet";
  if (state === "updating") {
    icon = <ArrowClockwise size={15} className="shrink-0 text-faint motion-safe:animate-spin" />;
    text = "Updating from Railway";
  } else if (state === "blocked") {
    icon = <Hourglass size={15} className="shrink-0 text-faint" />;
    text = `Railway is busy. Showing numbers from ${age ?? "earlier"}, trying again ${timeUntil(blockedUntil!, now)}.`;
  } else if (state === "failed") {
    icon = <WarningCircle size={15} className="shrink-0 text-danger" />;
    text = `Couldn't reach Railway. Showing numbers from ${age ?? "earlier"}.`;
  }

  return (
    <p className={cx("flex items-start gap-1.5 text-[13px] text-muted", className)} aria-live="polite">
      <span className="mt-px">{icon}</span>
      <span>
        {text}
        {state === "failed" ? (
          <>
            {" "}
            <button type="button" onClick={retry} className="font-medium text-fg underline decoration-line-strong underline-offset-4">
              Try again
            </button>
          </>
        ) : null}
      </span>
    </p>
  );
}

/** Shown once, before the first refresh has saved any numbers. */
export function FirstLoad({ live }: { live: LiveStatus }) {
  const { state, now, blockedUntil, error, retry } = useLiveRefresh(live);

  let icon = <ArrowClockwise size={24} className="text-faint motion-safe:animate-spin" />;
  let title = "Getting your numbers from Railway";
  let body = "The first read can take up to a minute. After that, pages open straight away.";
  if (state === "blocked") {
    icon = <Hourglass size={24} className="text-faint" />;
    title = "Railway is busy right now";
    body = `It asked to wait a moment. Trying again ${timeUntil(blockedUntil!, now)}.`;
  } else if (state === "failed") {
    icon = <WarningCircle size={24} className="text-danger" />;
    title = "Couldn't reach Railway";
    body = error ?? "Try again in a moment.";
  }

  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-6" aria-live="polite">
      {icon}
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm text-muted">{body}</p>
      </div>
      {state === "failed" ? (
        <button type="button" onClick={retry} className={buttonClass.secondary}>
          Try again
        </button>
      ) : null}
    </div>
  );
}
