import { useEffect, useState } from "react";
import { APP_NAME } from "@/lib/branding";
import { cn } from "@/lib/utils";

const stages = {
  session: { percent: 0, label: "Restaurando sesión" },
  profile: { percent: 25, label: "Cargando perfil" },
  workspaces: { percent: 50, label: "Cargando espacios" },
  members: { percent: 75, label: "Cargando miembros" },
} as const;

const SHOW_PROGRESS_AFTER_MS = 1_500;
const SHOW_RETRY_AFTER_MS = 12_000;

interface LogoLoaderProps {
  stage: keyof typeof stages;
  startedAt: number;
  className?: string;
}

/** Shows completed startup steps when the app takes longer than usual to open. */
export function LogoLoader({ stage, startedAt, className }: LogoLoaderProps) {
  const [showProgress, setShowProgress] = useState(
    () => Date.now() - startedAt >= SHOW_PROGRESS_AFTER_MS,
  );
  const [slow, setSlow] = useState(() => Date.now() - startedAt >= SHOW_RETRY_AFTER_MS);
  const { percent, label } = stages[stage];

  useEffect(() => {
    const elapsed = Date.now() - startedAt;
    const progressTimer = window.setTimeout(
      () => setShowProgress(true),
      Math.max(0, SHOW_PROGRESS_AFTER_MS - elapsed),
    );
    const retryTimer = window.setTimeout(
      () => setSlow(true),
      Math.max(0, SHOW_RETRY_AFTER_MS - elapsed),
    );
    return () => {
      window.clearTimeout(progressTimer);
      window.clearTimeout(retryTimer);
    };
  }, [startedAt]);

  return (
    <div className={cn("flex min-h-screen flex-1 flex-col items-center justify-center gap-5 bg-surface px-4", className)}>
      <img
        src="/brand/pritio-logo-1024.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        className={cn("h-24 w-24 select-none object-contain", !slow && "pritio-logo-spin")}
      />
      <p className="text-sm font-semibold tracking-wide text-ink-muted">{APP_NAME}</p>
      {showProgress ? (
        <div className="w-full max-w-64">
          <div className="mb-2 flex justify-between gap-3 text-xs text-ink-soft">
            <span>{label}</span>
            <span className="tabular-nums">{percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Progreso de inicio"
            aria-valuenow={percent}
            aria-valuetext={`${percent}% · ${label}`}
            className="h-1.5 overflow-hidden rounded-full bg-surface-muted"
          >
            <div
              className="h-full rounded-full bg-pritio-blue transition-[width] motion-reduce:transition-none"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      ) : (
        <span role="status" className="sr-only">Cargando {APP_NAME}</span>
      )}
      {slow && (
        <div className="flex flex-col items-center gap-3 text-center">
          <p role="status" className="text-sm text-ink-soft">La aplicación está tardando en iniciar.</p>
          <button
            type="button"
            className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink"
            onClick={() => window.location.reload()}
          >
            Reintentar
          </button>
        </div>
      )}
    </div>
  );
}
