import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center gap-4 px-6">
      <h1 className="text-xl font-semibold tracking-tight">Not found</h1>
      <p className="text-sm text-muted">This app isn&apos;t in your Railway workspace anymore, or the link is wrong.</p>
      <Link href="/" className={`${buttonClass.primary} self-start`}>
        Back to all apps
      </Link>
    </div>
  );
}
