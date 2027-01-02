import { emitAppEvent, onAppEvent } from "@/lib/appEvents";
import type { PlanResource } from "@/types";

/**
 * Plan-limit gate bus. UI gates (and server-error backstops) call
 * `openUpgrade(resource)`; the app-wide `UpgradeHost` listens and shows the
 * upsell modal. Kept framework-agnostic so any component (even ones deep in
 * portals) can trigger the prompt without prop-drilling.
 */

export interface BillingUpgradeEvent {
  resource: PlanResource;
  workspaceId?: string;
}

export const PLAN_LIMIT_EVENT = "pritio:plan-limit";
/** El usuario pide ver los planes (p. ej. desde una alerta de límite alcanzado). */
export const PLAN_VIEW_EVENT = "pritio:view-plans";

export function openUpgrade(resource: PlanResource, workspaceId?: string): void {
  emitAppEvent<BillingUpgradeEvent>(PLAN_LIMIT_EVENT, { resource, workspaceId });
}

/** Abre el modal de planes sin asociar un recurso concreto. */
export function openPlans(): void {
  emitAppEvent(PLAN_VIEW_EVENT);
}

export function onPlanLimit(cb: (event: BillingUpgradeEvent) => void): () => void {
  return onAppEvent<BillingUpgradeEvent>(PLAN_LIMIT_EVENT, (payload) => {
    if (payload) cb(payload);
  });
}

export function onViewPlans(cb: () => void): () => void {
  return onAppEvent(PLAN_VIEW_EVENT, cb);
}
