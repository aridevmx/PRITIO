import { useState } from "react";
import { useToast } from "@/components/Toast";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";
import { updateTask } from "@/features/tasks/api";
import { QUADRANTS, QUADRANT_ORDER } from "@/features/tasks/quadrants";
import { getMiDiaToday } from "@/features/home/miDiaSettings";
import type { Quadrant, Task, UpdateTaskPayload } from "@/types";

export function InboxTaskActions({ task, onSaved }: { task: Task; onSaved: (task: Task) => void }) {
  const { workspaces } = useWorkspace();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const workspace = workspaces.find((space) => space.id === task.workspaceId);
  const today = getMiDiaToday(workspace ?? null);
  const inMyDay = task.myDayDate === today;
  if (!workspace) return null;

  const save = async (patch: UpdateTaskPayload) => {
    setSaving(true);
    try {
      const updated = await updateTask(task.id, patch);
      onSaved({ ...task, quadrant: updated.quadrant, inboxed: updated.inboxed, myDayDate: updated.myDayDate, updatedAt: updated.updatedAt });
    } catch {
      toast.error("No se pudo organizar el registro. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 px-3 py-2">
      <select
        aria-label={"Cuadrante de " + task.title}
        value={task.inboxed ? "inbox" : task.quadrant}
        disabled={saving}
        onChange={(event) => {
          const next = event.target.value as Quadrant | "inbox";
          void save(next === "inbox" ? { quadrant: "later", inboxed: true } : { quadrant: next, inboxed: false });
        }}
        className="min-w-0 rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
      >
        {(task.kind === "task" || task.inboxed) && <option value="inbox">Por clasificar</option>}
        {QUADRANT_ORDER.map((id) => <option key={id} value={id}>{QUADRANTS[id].title}</option>)}
      </select>
      {task.kind === "task" && (
        <button
          type="button"
          aria-pressed={inMyDay}
          disabled={saving}
          onClick={() => void save({ myDayDate: inMyDay ? null : today })}
          className="rounded-md border border-line px-2 py-1 text-xs font-medium text-ink hover:bg-surface-muted aria-pressed:bg-pritio-purple/15 disabled:opacity-50"
        >
          {inMyDay ? "En Mi día" : "Agregar a Mi día"}
        </button>
      )}
    </div>
  );
}
