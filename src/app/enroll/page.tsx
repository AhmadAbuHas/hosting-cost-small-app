import type { Metadata } from "next";
import { EnrollPanel } from "@/components/enroll-panel";
import { Mark } from "@/components/ui";

export const metadata: Metadata = { title: "Fingerprint" };

export default function EnrollPage() {
  return (
    <div className="safe-top safe-bottom mx-auto flex min-h-[100dvh] w-full max-w-sm flex-col px-6">
      <div className="flex h-16 items-center gap-2.5 text-[15px] font-semibold tracking-tight">
        <Mark />
        Hosting
      </div>
      <div className="flex flex-1 flex-col justify-center pb-16">
        <EnrollPanel />
      </div>
    </div>
  );
}
