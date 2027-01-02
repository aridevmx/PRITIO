import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AppIcon } from "@/components/AppIcon";
import { Funnel, Plus, MagnifyingGlass, X } from "@phosphor-icons/react";
import type { Quadrant } from "@/types";
import { QUADRANTS, QUADRANT_ORDER } from "@/features/tasks/quadrants";

export type SmartFilter =
  | "all"
  | "overdue"
  | "today"
  | "noQuadrant"
  | "myDay"
  | "byWorkspace"
  | "byProject";
export type InboxGroupMode = "cuadrante" | "proyecto" | "lista";

export function InboxGrouping({
  value,
  onChange,
}: {
  value: InboxGroupMode;
  onChange: (mode: InboxGroupMode) => void;
}) {
  return (
    <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
      Agrupar por
      <select
        value={value}
        onChange={(event) =>
          onChange(event.currentTarget.value as InboxGroupMode)
        }
        className="min-h-11 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink lg:min-h-8"
      >
        <option value="cuadrante">Cuadrante</option>
        <option value="proyecto">Proyecto</option>
        <option value="lista">Sin agrupar</option>
      </select>
    </label>
  );
}

interface FilterBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeSmartFilter: SmartFilter;
  onSmartFilterChange: (f: SmartFilter) => void;
  onCreateFilter: () => void;
  quadrantFilter: Quadrant | null;
  onQuadrantFilterChange: (q: Quadrant | null) => void;
  taskCount: number;
  hasAdditionalFilters: boolean;
  mobileOptions: ReactNode;
  grouping: ReactNode;
}

export function FilterBar({
  searchQuery,
  onSearchChange,
  activeSmartFilter,
  onSmartFilterChange,
  onCreateFilter,
  quadrantFilter,
  onQuadrantFilterChange,
  taskCount,
  hasAdditionalFilters,
  mobileOptions,
  grouping,
}: FilterBarProps) {
  const [showQuadrantFilters, setShowQuadrantFilters] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const filtersId = useId();
  const hasActiveFilters =
    activeSmartFilter !== "all" ||
    quadrantFilter !== null ||
    hasAdditionalFilters;

  const smartFilters: { key: SmartFilter; label: string }[] = [
    { key: "all", label: "Todas" },
    { key: "overdue", label: "Vencidas" },
    { key: "today", label: "Hoy" },
    { key: "noQuadrant", label: "Por clasificar" },
    { key: "myDay", label: "Mi día" },
  ];

  return (
    <div className="space-y-3">
      {/* Search + Create Filter */}
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <AppIcon
            glyph={MagnifyingGlass}
            size="sm"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            type="search"
            aria-label="Buscar tareas"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar tareas..."
            className="min-h-11 w-full rounded-xl border border-line bg-surface-subtle py-2 pl-10 pr-10 text-base text-ink outline-none placeholder:text-ink-soft focus:border-pritio-blue focus:ring-1 focus:ring-pritio-blue/20 lg:min-h-0 lg:text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Borrar búsqueda"
              className="absolute inset-y-0 right-1 grid w-9 place-items-center text-ink-soft hover:text-ink"
            >
              <AppIcon glyph={X} size="sm" />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-expanded={showFilters}
          aria-controls={filtersId}
          aria-label={hasActiveFilters ? "Filtros activos" : "Filtros"}
          onClick={() => setShowFilters((open) => !open)}
          className={cn(
            "flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold lg:hidden",
            hasActiveFilters || showFilters
              ? "border-pritio-blue bg-pritio-blue/15 text-ink"
              : "border-line bg-surface text-ink",
          )}
        >
          <AppIcon glyph={Funnel} size="sm" />
          Filtros
          {hasActiveFilters && (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-pritio-blue"
            />
          )}
        </button>
        <button
          type="button"
          onClick={onCreateFilter}
          className="hidden items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink lg:flex"
        >
          <AppIcon glyph={Plus} size="sm" />
          Crear filtro
        </button>
      </div>

      <p className="text-sm font-medium text-ink-soft lg:hidden">
        {taskCount} {taskCount === 1 ? "tarea" : "tareas"}
      </p>
      <div
        id={filtersId}
        className={cn(
          "space-y-3 rounded-xl border border-line bg-surface-subtle p-3 lg:block lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0",
          !showFilters && "hidden",
        )}
      >
        {showFilters && <div className="lg:hidden">{mobileOptions}</div>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="hidden text-sm font-medium text-ink-soft lg:block">
            {taskCount} {taskCount === 1 ? "tarea" : "tareas"}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {smartFilters.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => onSmartFilterChange(f.key)}
                aria-pressed={activeSmartFilter === f.key}
                className={cn(
                  "min-h-10 rounded-full border px-3 py-1 text-xs font-semibold transition-colors lg:min-h-0",
                  activeSmartFilter === f.key
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-surface text-ink-soft hover:bg-surface-muted hover:text-ink",
                )}
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowQuadrantFilters(!showQuadrantFilters)}
              aria-expanded={showQuadrantFilters}
              className={cn(
                "flex min-h-10 items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors lg:min-h-0",
                showQuadrantFilters
                  ? "border-pritio-blue bg-pritio-blue/10 text-pritio-blue"
                  : "border-line bg-surface text-ink-soft hover:bg-surface-muted hover:text-ink",
              )}
            >
              <AppIcon glyph={Funnel} size="xs" />
              Cuadrante
            </button>
          </div>
        </div>

        {/* Quadrant Filter Chips */}
        {showQuadrantFilters && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onQuadrantFilterChange(null)}
              aria-pressed={quadrantFilter === null}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors",
                quadrantFilter === null
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-surface text-ink-soft hover:bg-surface-muted hover:text-ink",
              )}
            >
              Todos
            </button>
            {QUADRANT_ORDER.flatMap((key) => {
              const meta = QUADRANTS[key];
              if (!meta) return [];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    onQuadrantFilterChange(quadrantFilter === key ? null : key)
                  }
                  aria-pressed={quadrantFilter === key}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors",
                    quadrantFilter === key
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-surface text-ink-soft hover:bg-surface-muted hover:text-ink",
                  )}
                >
                  {meta.title}
                </button>
              );
            })}
          </div>
        )}
        {grouping}
        <button
          type="button"
          onClick={onCreateFilter}
          className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink hover:bg-surface-muted lg:hidden"
        >
          <AppIcon glyph={Plus} size="sm" />
          Crear filtro
        </button>
      </div>
    </div>
  );
}
