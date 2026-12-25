import { WarningCircle } from "@phosphor-icons/react/ssr";
import { RefreshButton } from "./refresh-button";

/** The Google Sheet could not be read: nothing to show until it answers. */
export function LoadError({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-6">
      <WarningCircle size={24} className="text-danger" />
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm text-muted">{message}</p>
      </div>
      <div className="flex items-center gap-2 text-sm text-muted">
        <RefreshButton /> Try again
      </div>
    </div>
  );
}
