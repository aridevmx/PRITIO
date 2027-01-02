import { useId, useRef, useState, type FormEvent } from "react";
import { ArrowUp, CircleNotch, Plus } from "@phosphor-icons/react";
import { AppIcon } from "@/components/AppIcon";
import { useToast } from "@/components/Toast";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";
import { createTask } from "@/features/tasks/api";
import { parsePlanLimitError } from "@/features/billing/guarded";
import { openUpgrade } from "@/features/billing/upgrade";

export function BottomQuickAdd() {
  const { currentWorkspace, profile } = useWorkspace();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const errorId = useId();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = text.trim();
    if (!title || !currentWorkspace || !profile || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const task = await createTask({
        workspaceId: currentWorkspace.id,
        createdBy: profile.id,
        title,
        kind: "task",
        quadrant: "later",
        inboxed: true,
        visibility: currentWorkspace.type === "family" ? "assigned" : "all",
      });
      window.dispatchEvent(
        new CustomEvent("pritio:tasks-changed", {
          detail: { task, workspaceId: task.workspaceId },
        }),
      );
      setText("");
      toast.success("Tarea guardada en Por clasificar.");
    } catch (err) {
      const limit = parsePlanLimitError(err);
      if (limit) {
        setError("El espacio alcanzó el límite de tareas activas.");
        openUpgrade(limit, currentWorkspace.id);
      } else {
        setError("No se pudo guardar la tarea. Intenta de nuevo.");
      }
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <div data-quick-capture className="pointer-events-none fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-0 right-0 z-[55] px-4 lg:bottom-6 lg:left-72 lg:right-0 lg:px-0">
      <form
        onSubmit={handleSubmit}
        aria-busy={saving}
        className="pointer-events-auto mx-auto w-full max-w-3xl"
      >
        {error && (
          <p
            id={errorId}
            role="alert"
            className="mb-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm text-ink"
          >
            {error}
          </p>
        )}
        <div className="flex items-center gap-1 rounded-full border border-line bg-surface/75 py-1 pl-4 pr-1 shadow-elevated backdrop-blur-xl transition-colors focus-within:border-pritio-blue focus-within:ring-2 focus-within:ring-pritio-blue/25">
          <AppIcon glyph={Plus} size="sm" className="shrink-0 text-ink-soft" />
          <input
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setError("");
            }}
            placeholder="Captura rápida…"
            aria-label="Captura rápida"
            aria-describedby={error ? errorId : undefined}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            readOnly={saving}
            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-base text-ink outline-none placeholder:text-ink-soft lg:text-sm"
          />
          <button
            type="submit"
            disabled={!text.trim() || saving || !currentWorkspace || !profile}
            aria-label={saving ? "Guardando tarea" : "Guardar tarea rápida"}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-white transition-colors disabled:cursor-not-allowed disabled:opacity-40 lg:h-9 lg:w-9"
          >
            <AppIcon
              glyph={saving ? CircleNotch : ArrowUp}
              size="sm"
              className={saving ? "motion-safe:animate-spin" : undefined}
            />
          </button>
        </div>
      </form>
    </div>
  );
}
