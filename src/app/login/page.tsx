import type { Metadata } from "next";
import { LoginPanel } from "@/components/login-panel";
import { Mark } from "@/components/ui";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="safe-top safe-bottom mx-auto flex min-h-[100dvh] w-full max-w-sm flex-col px-6">
      <div className="flex h-16 items-center gap-2.5 text-[15px] font-semibold tracking-tight">
        <Mark />
        Hosting
      </div>
      <div className="flex flex-1 flex-col justify-center pb-16">
        <h1 className="text-[28px] font-semibold tracking-tight">Sign in</h1>
        <p className="mt-1 text-sm text-muted">What your apps cost, and what clients owe.</p>
        <div className="mt-8">
          <LoginPanel />
        </div>
      </div>
    </div>
  );
}
