import { Suspense } from "react";
import { Dashboard, DashboardSkeleton } from "@/components/dashboard";
import { Shell } from "@/components/shell";

export default function Home() {
  return (
    <Shell>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </Shell>
  );
}
