"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setBillableEnvs, setClientName, setVisibility } from "@/app/actions";
import { money } from "@/lib/format";
import { buttonClass, cx, inputClass } from "./ui";

export function ClientNameField({ projectId, initial, disabled }: { projectId: string; initial: string; disabled?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const dirty = value.trim() !== saved.trim();

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!dirty) return;
        start(async () => {
          setError(null);
          const res = await setClientName(projectId, value);
          if (!res.ok) return setError(res.error);
          setSaved(value.trim());
          router.refresh();
        });
      }}
    >
      <label htmlFor="client-name" className="text-sm font-medium">
        Client
      </label>
      <div className="flex gap-2">
        <input
          id="client-name"
          className={inputClass}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Who pays for this app"
          autoComplete="off"
          disabled={disabled}
        />
        <button type="submit" className={buttonClass.secondary} disabled={!dirty || pending || disabled}>
          {pending ? "Saving" : "Save"}
        </button>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </form>
  );
}

type Env = { id: string; name: string; cost: number; services: { name: string; cost: number }[] };

/** One switch per environment: is its cost passed on to the client? */
export function BillableToggles({
  projectId,
  envs,
  setting,
  disabled,
}: {
  projectId: string;
  envs: Env[];
  setting: "all" | "none" | string[];
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const initial = new Set(setting === "all" ? envs.map((e) => e.id) : setting === "none" ? [] : setting);
  const [selected, setSelected] = useState(initial);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
    const value = next.size === envs.length ? "all" : next.size === 0 ? "none" : [...next];
    start(async () => {
      setError(null);
      const res = await setBillableEnvs(projectId, value);
      if (!res.ok) {
        setError(res.error);
        setSelected(selected);
      } else router.refresh();
    });
  };

  return (
    <div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {envs.map((env) => {
          const on = selected.has(env.id);
          return (
            <li key={env.id} className="p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium">{env.name}</p>
                  <p className="text-sm text-muted">
                    <span className="num text-fg">{money(env.cost)}</span> this period, {on ? "billed to client" : "on you"}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`Bill ${env.name} to the client`}
                  disabled={disabled || pending}
                  onClick={() => toggle(env.id)}
                  className={cx(
                    "relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50",
                    on ? "bg-accent" : "bg-line-strong",
                  )}
                >
                  <span
                    className={cx(
                      "absolute top-1 left-1 size-5 rounded-full bg-[oklch(0.99_0.002_255)] shadow-sm transition-transform duration-200 ease-[var(--ease-out-quint)]",
                      on && "translate-x-5",
                    )}
                  />
                </button>
              </div>
              {env.services.length ? (
                <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">
                  {env.services.map((s) => (
                    <li key={s.name} className="flex items-baseline justify-between gap-3 text-muted">
                      <span className="truncate">{s.name}</span>
                      <span className="num text-fg">{money(s.cost)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}

const visibilityOptions = [
  { value: "auto", label: "Auto" },
  { value: "shown", label: "Always show" },
  { value: "hidden", label: "Hide" },
] as const;

export function VisibilityControl({
  projectId,
  value,
  disabled,
}: {
  projectId: string;
  value: "auto" | "shown" | "hidden";
  disabled?: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(value);
  const [pending, start] = useTransition();
  return (
    <div className="inline-flex self-start rounded-xl border border-line bg-surface-2 p-1" role="radiogroup" aria-label="Visibility on the dashboard">
      {visibilityOptions.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={current === o.value}
          disabled={disabled || pending}
          onClick={() => {
            setCurrent(o.value);
            start(async () => {
              const res = await setVisibility(projectId, o.value);
              if (!res.ok) setCurrent(value);
              else router.refresh();
            });
          }}
          className={cx(
            "h-8 rounded-[9px] px-3 text-[13px] font-medium transition-colors",
            current === o.value ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
