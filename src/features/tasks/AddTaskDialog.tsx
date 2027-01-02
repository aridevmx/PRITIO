import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";
import { useToast } from "@/components/Toast";
import { parsePlanLimitError } from "@/features/billing/guarded";
import { openUpgrade } from "@/features/billing/upgrade";
import { createTask } from "@/features/tasks/api";
import { allowedKindsForWorkspace } from "@/features/tasks/kinds";
import { QUADRANTS, QUADRANT_ORDER } from "@/features/tasks/quadrants";
import { QUADRANT_ICONS } from "@/features/tasks/quadrantIcons";
import { AppIcon } from "@/components/AppIcon";
import {
  Check,
  ChatCircleDots,
  ChatCircle,
  CircleNotch,
  X,
} from "@phosphor-icons/react";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/components/SegmentedControl";
import { DatePickerField } from "@/components/DatePickerField";
import { usePopover } from "@/hooks/usePopover";
import { onAppEvent } from "@/lib/appEvents";
import { cn } from "@/lib/utils";
import { getMiDiaToday } from "@/features/home/miDiaSettings";
import { listDocs, linkDocToTask, type Doc } from "@/features/docs/api";
import { NOTES_AND_BILLING_ENABLED } from "@/lib/featureAvailability";
import type {
  CreateTaskPayload,
  TaskKind,
  Quadrant,
  PlanResource,
} from "@/types";

export interface CreateTaskDialogOptions {
  quadrant?: Quadrant;
  kind?: TaskKind;
  title?: string;
  /** Cuando viene de la vista "Mi día": la tarea nace ya en Mi día de hoy. */
  myDay?: boolean;
  fromInbox?: boolean;
  trigger?: HTMLElement;
}

const KIND_OPTIONS: Record<TaskKind, { label: string; accent: string }> = {
  task: { label: "Tarea", accent: "text-pritio-blue" },
  meeting: { label: "Junta", accent: "text-pritio-purple" },
  event: { label: "Evento", accent: "text-pritio-coral" },
};

export function AddTaskDialog() {
  const { currentWorkspace, workspaces, profile } = useWorkspace();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const titleId = useId();
  const titleInput = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pendingSave = useRef(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<TaskKind>("task");
  const [quadrant, setQuadrant] = useState<Quadrant | "inbox">("do");
  const [fromInbox, setFromInbox] = useState(false);
  const [workspaceId, setWorkspaceId] = useState("");
  const workspace =
    workspaces.find((space) => space.id === workspaceId) ?? currentWorkspace;
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [myDay, setMyDay] = useState(false);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState<PlanResource | null>(null);

  // Notas/documentos a vincular con la tarea.
  const [docs, setDocs] = useState<Doc[]>([]);
  const [linkedDocIds, setLinkedDocIds] = useState<string[]>([]);
  const [docSearch, setDocSearch] = useState("");
  const {
    anchorRef,
    panelRef,
    open: docsOpen,
    toggle: toggleDocs,
    close: closeDocs,
    pos: docsPos,
  } = usePopover<HTMLButtonElement>({ align: "right" });

  useEffect(() => {
    return onAppEvent<CreateTaskDialogOptions>(
      "pritio:create-task",
      (options) => {
        if (dialog?.open) return;
        opener.current =
          options?.trigger ??
          (document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null);
        setError("");
        setLimit(null);
        setTitle(options?.title ?? "");
        setKind(options?.kind ?? "task");
        setFromInbox(Boolean(options?.fromInbox));
        setWorkspaceId("");
        setQuadrant(options?.quadrant ?? (options?.fromInbox ? "inbox" : "do"));
        setTime("");
        setMyDay(Boolean(options?.myDay));
        setDate("");
        setDocs([]);
        setLinkedDocIds([]);
        setDocSearch("");
        setOpen(true);
      },
    );
  }, [dialog]);

  useEffect(() => {
    if (!NOTES_AND_BILLING_ENABLED || !open || !workspace?.id) return;
    let cancelled = false;
    listDocs(workspace.id)
      .then((rows) => {
        if (!cancelled) setDocs(rows);
      })
      .catch(() => {
        if (!cancelled) setDocs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, workspace?.id]);

  useLayoutEffect(() => {
    if (!open || !dialog) return;
    dialog.showModal();
    titleInput.current?.focus();
    return () => {
      dialog.close();
      if (opener.current?.isConnected)
        opener.current.focus({ preventScroll: true });
    };
  }, [open, dialog]);

  function closeDialog() {
    if (pendingSave.current) return;
    closeDocs();
    setOpen(false);
  }

  function keepTabInDialog(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const controls = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]",
      ),
    ).filter(
      (element) =>
        element.tabIndex >= 0 &&
        element.getClientRects().length > 0 &&
        getComputedStyle(element).visibility === "visible",
    );
    const first = controls[0];
    const last = controls[controls.length - 1];
    const destination = event.shiftKey ? last : first;
    const boundary = event.shiftKey ? first : last;
    if (
      destination &&
      (document.activeElement === boundary ||
        document.activeElement === event.currentTarget)
    ) {
      event.preventDefault();
      destination.focus();
    }
  }

  const allowedKinds = useMemo(
    () => allowedKindsForWorkspace(workspace?.type),
    [workspace?.type],
  );
  const effectiveKind: TaskKind = allowedKinds.includes(kind) ? kind : "task";

  const kindOptions = allowedKinds.map((k): SegmentedOption<TaskKind> => ({
    value: k,
    label: KIND_OPTIONS[k].label,
    activeClassName: KIND_OPTIONS[k].accent,
  })) as [
    SegmentedOption<TaskKind>,
    SegmentedOption<TaskKind>,
    ...SegmentedOption<TaskKind>[],
  ];

  const dateAccent: "blue" | "purple" | "coral" =
    effectiveKind === "meeting"
      ? "purple"
      : effectiveKind === "event"
        ? "coral"
        : "blue";

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter((d) => d.title.toLowerCase().includes(q));
  }, [docs, docSearch]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const value = title.trim();
    if (!value || pendingSave.current) return;
    if (!workspace || !profile) return;
    if (effectiveKind !== "task" && !date) {
      setError("Selecciona una fecha para la agenda.");
      return;
    }
    if (effectiveKind === "meeting" && !time) {
      setError("Selecciona la hora de la junta.");
      return;
    }

    const start =
      effectiveKind === "meeting" ? new Date(`${date}T${time}`) : null;
    const payload: CreateTaskPayload = {
      workspaceId: workspace.id,
      title: value,
      quadrant: quadrant === "inbox" ? "later" : quadrant,
      kind: effectiveKind,
      inboxed: quadrant === "inbox" && effectiveKind === "task",
      visibility: workspace.type === "family" ? "assigned" : "all",
      createdBy: profile.id,
      myDayDate:
        myDay && effectiveKind === "task" ? getMiDiaToday(workspace) : null,
      startDate: date || null,
      endDate: effectiveKind === "event" ? date : null,
      dueDate: effectiveKind !== "task" ? date : null,
      startAt: start?.toISOString() ?? null,
      endAt: start
        ? new Date(start.getTime() + 30 * 60_000).toISOString()
        : null,
    };
    pendingSave.current = true;
    setSaving(true);
    setError("");
    setLimit(null);
    try {
      const task = await createTask(payload);

      for (const docId of linkedDocIds) {
        try {
          await linkDocToTask(docId, task.id, task.workspaceId);
        } catch {
          // Vincular notas no debe bloquear la creación de la tarea.
        }
      }

      window.dispatchEvent(
        new CustomEvent("pritio:tasks-changed", {
          detail: { task, workspaceId: task.workspaceId },
        }),
      );
      toast.success(
        effectiveKind === "meeting"
          ? "Junta creada"
          : effectiveKind === "event"
            ? "Evento creado"
            : "Tarea creada",
      );
      setTitle("");
      setLinkedDocIds([]);
      closeDocs();
      setOpen(false);
    } catch (err) {
      const resource = parsePlanLimitError(err);
      if (resource) {
        setLimit(resource);
        setError("El espacio alcanzó el límite de este tipo de registro.");
        return;
      }
      setError("No se pudo guardar. Intenta de nuevo.");
    } finally {
      pendingSave.current = false;
      setSaving(false);
    }
  };

  if (!open) return null;

  return createPortal(
    <dialog
      ref={setDialog}
      aria-labelledby={titleId}
      aria-modal="true"
      onKeyDown={keepTabInDialog}
      onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0 text-ink backdrop:bg-ink/30 backdrop:backdrop-blur-sm"
    >
      <div
        className="flex h-full items-end justify-center md:items-center"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
      >
        <div className="pritio-modal-enter max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-b-0 border-line bg-surface p-5 shadow-elevated md:mx-4 md:max-h-[90vh] md:max-w-md md:rounded-b-2xl md:border-b md:p-6">
          <div className="flex items-center gap-3">
            <h3 id={titleId} className="text-lg font-bold text-ink">
              {effectiveKind === "meeting"
                ? "Nueva junta"
                : effectiveKind === "event"
                  ? "Nuevo evento"
                  : "Nueva tarea"}
            </h3>
            <button
              type="button"
              onClick={closeDialog}
              disabled={saving}
              aria-label="Cerrar"
              className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <AppIcon glyph={X} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <input
              ref={titleInput}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Escribe un título…"
              aria-label="Título"
              autoComplete="off"
              spellCheck={false}
              disabled={saving}
              className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-base font-medium text-ink shadow-soft outline-none transition placeholder:text-ink-muted focus:border-pritio-blue focus:ring-2 focus:ring-pritio-blue/25"
            />

            {fromInbox && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-soft">
                  Espacio
                </span>
                <select
                  value={workspace?.id ?? ""}
                  onChange={(e) => {
                    setWorkspaceId(e.target.value);
                    setDocs([]);
                    setLinkedDocIds([]);
                    setDocSearch("");
                    closeDocs();
                  }}
                  disabled={saving}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                >
                  {workspaces.map((space) => (
                    <option key={space.id} value={space.id}>
                      {space.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <SegmentedControl
              value={effectiveKind}
              onChange={(next) => {
                setKind(next);
                if (next !== "task" && quadrant === "inbox")
                  setQuadrant("later");
              }}
              options={kindOptions}
              size="sm"
            />

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Cuadrante
              </p>
              <div className="grid grid-cols-2 gap-2">
                {fromInbox && effectiveKind === "task" && (
                  <button
                    type="button"
                    aria-pressed={quadrant === "inbox"}
                    onClick={() => setQuadrant("inbox")}
                    className={cn(
                      "col-span-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold",
                      quadrant === "inbox"
                        ? "border-pritio-blue bg-pritio-blue/10 text-ink"
                        : "border-line text-ink-soft",
                    )}
                  >
                    Por clasificar
                  </button>
                )}
                {QUADRANT_ORDER.map((qKey) => {
                  const meta = QUADRANTS[qKey];
                  const selected = quadrant === qKey;
                  return (
                    <button
                      key={qKey}
                      type="button"
                      onClick={() => setQuadrant(qKey)}
                      aria-pressed={selected}
                      className={cn(
                        "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors",
                        selected
                          ? cn(
                              meta.classes.borderStrong,
                              meta.classes.softBg,
                              meta.classes.accentText,
                            )
                          : "border-line text-ink-soft hover:border-line-strong hover:text-ink",
                      )}
                    >
                      <span className="flex w-full items-center gap-1.5">
                        {QUADRANT_ICONS[meta.iconKey]}
                        <span className="text-sm font-semibold leading-tight">
                          {meta.title}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "text-[11px] font-medium leading-tight",
                          selected ? "opacity-80" : "opacity-60",
                        )}
                      >
                        {meta.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-[11px] font-medium text-ink-muted">
                Fecha
              </span>
              <DatePickerField
                field="fecha-agregar"
                value={date}
                onChange={(d, nextTime) => {
                  setDate(d ?? "");
                  if (nextTime !== undefined) setTime(nextTime);
                }}
                time={time}
                showTime={effectiveKind === "meeting"}
                accent={dateAccent}
                placeholder={
                  effectiveKind === "task" ? "Sin fecha" : "Elige una fecha"
                }
                className="min-w-0 flex-1"
                portalTarget={dialog}
              />
            </div>

            {effectiveKind === "task" && (
              <label className="flex items-center gap-2 text-sm font-medium text-ink">
                <input
                  type="checkbox"
                  checked={myDay}
                  onChange={(e) => setMyDay(e.target.checked)}
                />
                Agregar a Mi día
              </label>
            )}

            {NOTES_AND_BILLING_ENABLED && (
              <div className="flex items-center gap-2">
                <span className="w-8 shrink-0 text-[11px] font-medium text-ink-muted">
                  Notas
                </span>
                <button
                  ref={anchorRef}
                  type="button"
                  onClick={toggleDocs}
                  aria-pressed={docsOpen}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                    linkedDocIds.length > 0
                      ? "border-pritio-purple/40 bg-pritio-purple/10 text-pritio-purple"
                      : "border-line text-ink-soft hover:border-pritio-purple/50 hover:bg-surface-muted hover:text-ink",
                  )}
                >
                  <AppIcon glyph={ChatCircleDots} size="sm" />
                  <span className="min-w-0">
                    {linkedDocIds.length > 0
                      ? `${linkedDocIds.length} ${linkedDocIds.length === 1 ? "nota vinculada" : "notas vinculadas"}`
                      : "Vincular nota (documento)"}
                  </span>
                </button>
              </div>
            )}

            {NOTES_AND_BILLING_ENABLED &&
              docsOpen &&
              createPortal(
                <div
                  ref={panelRef}
                  className="fixed z-[10002] w-[18rem] max-w-[calc(100vw-1rem)] rounded-xl border border-line bg-surface p-1.5 shadow-elevated"
                  style={{
                    top: docsPos?.top ?? -9999,
                    left: docsPos?.left ?? -9999,
                    visibility: docsPos ? "visible" : "hidden",
                  }}
                >
                  <input
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                    placeholder="Buscar nota…"
                    aria-label="Buscar nota"
                    autoComplete="off"
                    spellCheck={false}
                    className="mb-1.5 w-full rounded-lg border border-line bg-surface-muted px-2.5 py-1.5 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-pritio-blue"
                  />
                  <div className="max-h-56 overflow-y-auto">
                    {filteredDocs.length === 0 ? (
                      <p className="px-2 py-3 text-center text-xs text-ink-muted">
                        {docs.length === 0
                          ? "Aún no hay notas. Créalas en la sección Notas."
                          : "Sin resultados."}
                      </p>
                    ) : (
                      filteredDocs.map((d) => {
                        const linked = linkedDocIds.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setLinkedDocIds((prev) =>
                                linked
                                  ? prev.filter((x) => x !== d.id)
                                  : [...prev, d.id],
                              );
                              closeDocs();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-ink transition-colors hover:bg-surface-muted"
                          >
                            <AppIcon
                              glyph={ChatCircle}
                              className="text-pritio-purple/70"
                            />
                            <span className="min-w-0 flex-1 truncate">
                              {d.title || "Sin título"}
                            </span>
                            <span
                              className={cn(
                                "grid h-4 w-4 shrink-0 place-items-center rounded border transition-colors",
                                linked
                                  ? "border-pritio-purple bg-pritio-purple text-white"
                                  : "border-line",
                              )}
                            >
                              {linked && <AppIcon glyph={Check} size="xs" />}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>,
                dialog ?? document.body,
              )}

            {error && (
              <div className="rounded-xl border border-line bg-surface-muted px-3 py-2">
                <p role="alert" className="text-sm text-ink">
                  {error}
                </p>
                {limit && workspace && NOTES_AND_BILLING_ENABLED && (
                  <button
                    type="button"
                    className="min-h-11 text-sm font-semibold text-ink underline"
                    onClick={() => {
                      closeDialog();
                      openUpgrade(limit, workspace.id);
                    }}
                  >
                    Ver planes
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center gap-3 pt-1">
              <p className="hidden text-xs text-ink-muted sm:block sm:flex-1">
                Enter para crear · Esc para cerrar
              </p>
              <button
                type="button"
                onClick={closeDialog}
                disabled={saving}
                className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!title.trim() || saving}
                className="flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saving && (
                  <AppIcon
                    glyph={CircleNotch}
                    size="sm"
                    className="animate-spin"
                  />
                )}
                Crear
              </button>
            </div>
          </form>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
