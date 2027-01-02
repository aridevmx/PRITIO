import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { AppIcon } from "@/components/AppIcon";
import {
  CalendarBlank,
  CaretLeft,
  CaretRight,
  DotsSixVertical,
} from "@phosphor-icons/react";
import { parseDateOnly } from "@/features/tasks/dates";
import { cn, localDateStr } from "@/lib/utils";
import type { Task } from "@/types";

const DAY_NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function scheduleDay(task: Task): string | null {
  return (
    task.dueDate ??
    task.startDate ??
    (task.startAt ? localDateStr(new Date(task.startAt)) : null)
  );
}

function shiftDay(date: Date, days: number): Date {
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + days);
  return shifted;
}

const shortDate = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
});
const fullDate = new Intl.DateTimeFormat("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

function DraggableTaskCard({ task }: { task: Task }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: task.id,
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={{ touchAction: "none", opacity: isDragging ? 0.4 : 1 }}
      className="rounded-lg border border-line bg-surface-muted px-2 py-1.5 text-xs text-ink cursor-grab active:cursor-grabbing"
    >
      <div className="flex items-center gap-1.5">
        <span className="text-ink-muted" aria-hidden="true">
          <AppIcon glyph={DotsSixVertical} size="xs" />
        </span>
        <p className="truncate font-medium flex-1">{task.title}</p>
      </div>
    </div>
  );
}

function DroppableDay({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`min-h-[200px] rounded-xl border border-line bg-surface p-2 transition-colors ${isOver ? "border-pritio-blue bg-pritio-blue/5" : ""}`}
    >
      {children}
    </div>
  );
}

interface PlanBoardProps {
  tasks: Task[];
  onTaskMove: (taskId: string, newDate: string) => void;
}

function DailyTask({
  task,
  onTaskMove,
}: {
  task: Task;
  onTaskMove: PlanBoardProps["onTaskMove"];
}) {
  const scheduledDay = scheduleDay(task);
  const action = scheduledDay ? "Mover a otro día" : "Programar";
  return (
    <li className="py-3">
      <p className="min-w-0 break-words text-sm font-medium text-ink">
        {task.title}
      </p>
      <details className="mt-1">
        <summary
          aria-label={`${action}: ${task.title}`}
          className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg pr-3 text-sm font-medium text-ink-soft hover:text-ink [&::-webkit-details-marker]:hidden"
        >
          <AppIcon glyph={CalendarBlank} size="sm" />
          {action}
        </summary>
        <label className="flex flex-wrap items-center gap-2 pb-1 text-sm text-ink-soft">
          Nueva fecha
          <input
            type="date"
            aria-label={`Nueva fecha: ${task.title}`}
            value={scheduledDay ?? ""}
            onChange={(event) => {
              const day = event.currentTarget.value;
              if (day && day !== scheduledDay) onTaskMove(task.id, day);
            }}
            className="min-h-11 max-w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink"
          />
        </label>
      </details>
    </li>
  );
}

export function PlanBoard({ tasks, onTaskMove }: PlanBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(() =>
    localDateStr(new Date()),
  );
  const today = localDateStr(new Date());
  const selectedDate = parseDateOnly(selectedDay);
  const monday = shiftDay(selectedDate, -((selectedDate.getDay() + 6) % 7));
  const week = DAY_NAMES.map((name, index) => {
    const date = shiftDay(monday, index);
    const key = localDateStr(date);
    return {
      name,
      date,
      key,
      tasks: tasks.filter((task) => scheduleDay(task) === key),
    };
  });
  const selectedTasks =
    week.find((day) => day.key === selectedDay)?.tasks ?? [];
  const unscheduledTasks = tasks.filter((task) => scheduleDay(task) === null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over) return;

    const targetDay = String(over.id);
    if (!targetDay.startsWith("day-")) return;

    const newDate = targetDay.slice(4);

    const taskId = active.id as string;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    const currentDue = scheduleDay(task);
    if (currentDue !== newDate) {
      onTaskMove(taskId, newDate);
    }
  };

  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : null;

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Semana anterior"
            className="grid h-11 w-11 place-items-center rounded-lg border border-line text-ink hover:bg-surface-muted"
            onClick={() =>
              setSelectedDay(localDateStr(shiftDay(selectedDate, -7)))
            }
          >
            <AppIcon glyph={CaretLeft} size="sm" />
          </button>
          <button
            type="button"
            aria-label="Semana siguiente"
            className="grid h-11 w-11 place-items-center rounded-lg border border-line text-ink hover:bg-surface-muted"
            onClick={() =>
              setSelectedDay(localDateStr(shiftDay(selectedDate, 7)))
            }
          >
            <AppIcon glyph={CaretRight} size="sm" />
          </button>
        </div>
        <p
          aria-live="polite"
          className="text-center text-sm font-semibold text-ink"
        >
          {shortDate.format(monday)} – {shortDate.format(shiftDay(monday, 6))}
        </p>
        <button
          type="button"
          onClick={() => setSelectedDay(today)}
          className="min-h-11 rounded-lg border border-line px-3 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          Hoy
        </button>
      </div>

      <div className="lg:hidden">
        <div
          role="group"
          aria-label="Día del plan semanal"
          className="grid grid-cols-7 gap-1"
        >
          {week.map(({ name, date, key, tasks: dayTasks }) => (
            <button
              key={key}
              type="button"
              aria-label={`${fullDate.format(date)}, ${dayTasks.length} ${dayTasks.length === 1 ? "tarea" : "tareas"}`}
              aria-pressed={selectedDay === key}
              aria-current={today === key ? "date" : undefined}
              onClick={() => setSelectedDay(key)}
              className={cn(
                "flex min-h-12 flex-col items-center justify-center rounded-lg border px-0.5 text-sm font-semibold",
                selectedDay === key
                  ? "border-pritio-blue bg-pritio-blue/15 text-ink"
                  : "border-transparent text-ink-soft hover:bg-surface-muted",
              )}
            >
              <span className="text-[11px]">{name}</span>
              {date.getDate()}
            </button>
          ))}
        </div>
        <div className="mt-5 flex items-baseline justify-between gap-2 border-b border-line pb-2">
          <h3
            aria-live="polite"
            className="text-base font-semibold text-ink first-letter:uppercase"
          >
            {fullDate.format(selectedDate)}
          </h3>
          <span className="whitespace-nowrap text-sm text-ink-soft">
            {selectedTasks.length}{" "}
            {selectedTasks.length === 1 ? "tarea" : "tareas"}
          </span>
        </div>
        {selectedTasks.length === 0 ? (
          <p className="py-6 text-sm text-ink-soft">
            Sin tareas programadas para este día.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {selectedTasks.map((task) => (
              <DailyTask key={task.id} task={task} onTaskMove={onTaskMove} />
            ))}
          </ul>
        )}
      </div>

      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="hidden grid-cols-7 gap-2 lg:grid">
          {week.map(({ name, key, tasks: dayTasks }) => {
            return (
              <DroppableDay key={key} id={`day-${key}`}>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-ink-soft">{name}</h3>
                  <span className="text-[10px] text-ink-soft">
                    {key.slice(5)}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {dayTasks.map((t) => (
                    <DraggableTaskCard key={t.id} task={t} />
                  ))}
                  {dayTasks.length === 0 && (
                    <p className="rounded-lg border border-dashed border-line px-1.5 py-3 text-center text-[10px] text-ink-muted">
                      Suelta aquí
                    </p>
                  )}
                </div>
              </DroppableDay>
            );
          })}
        </div>
        <DragOverlay>
          {activeTask ? (
            <div className="rounded-lg border border-line bg-surface-muted px-2 py-1.5 text-xs text-ink shadow-lg">
              <p className="truncate font-medium">{activeTask.title}</p>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {unscheduledTasks.length > 0 && (
        <details className="mt-4 rounded-xl border border-line bg-surface px-3">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-ink">
            Sin fecha ({unscheduledTasks.length})
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {unscheduledTasks.map((task) => (
              <DailyTask key={task.id} task={task} onTaskMove={onTaskMove} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
