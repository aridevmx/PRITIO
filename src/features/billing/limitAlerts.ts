import {
  formatLimit,
  limitFor,
  usageFor,
  PLAN_RESOURCE_LABELS,
  type UsageSnapshot,
} from "@/features/billing/limits";
import type { PlanLimits, PlanResource, WorkspacePlan } from "@/types";

const NEAR_RATIO = 0.8;

export interface PlanLimitAlert {
  resource: PlanResource;
  kind: "at" | "near";
  current: number;
  limit: number;
  label: string;
  message: string;
}

/** Evalúa qué recursos están cerca o ya en el límite del plan actual. */
export function computeLimitAlerts(
  limits: PlanLimits,
  usage: UsageSnapshot,
  plan: WorkspacePlan,
): PlanLimitAlert[] {
  const resources: PlanResource[] = [
    "members",
    "active_tasks",
    "projects",
    "assignees",
    "blocked_days",
    "workspaces",
    "meetings",
    "events",
  ];
  const out: PlanLimitAlert[] = [];

  for (const resource of resources) {
    const limit = limitFor(limits, resource);
    if (!Number.isFinite(limit) || limit <= 0) continue;
    const current = usageFor(usage, resource);
    const ratio = current / limit;
    if (ratio < NEAR_RATIO) continue;

    const kind: "at" | "near" = ratio >= 1 ? "at" : "near";
    const label = PLAN_RESOURCE_LABELS[resource];
    const used = formatLimit(current);
    const total = formatLimit(limit);

    const message =
      kind === "at"
        ? plan === "free"
          ? `Llegaste al límite de ${label.toLowerCase()} (${used} de ${total}). Cambia a Pro para subirlo.`
          : `Tu plan Pro alcanzó el límite de ${label.toLowerCase()} (${used} de ${total}).`
        : `Llevas ${used} de ${total} ${label.toLowerCase()} (${Math.round(
            ratio * 100,
          )}%).`;

    out.push({ resource, kind, current, limit, label, message });
  }

  return out;
}
