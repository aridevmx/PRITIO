import { useEffect, useRef } from "react";
import { useBilling } from "@/features/billing/BillingProvider";
import { useToast } from "@/components/Toast";
import { computeLimitAlerts } from "@/features/billing/limitAlerts";
import { openPlans } from "@/features/billing/upgrade";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";

/**
 * Host persistente (se monta fuera del AppShell por ruta, así sobrevive a
 * los cambios de ruta) que evalúa los límites del plan y lanza alertas de
 * toast cuando un recurso alcanza el 80 % ("cerca") o el 100 % ("límite")
 * de su cuota. Cada alerta se dispara una sola vez por sesión.
 */
export function LimitAlertHost() {
  const { usage, currentLimits, effectivePlan } = useBilling();
  const { currentWorkspace } = useWorkspace();
  const { toast } = useToast();
  const warned = useRef<Set<string>>(new Set());
  const workspaceId = currentWorkspace?.id;

  useEffect(() => {
    if (!workspaceId) return;
    const alerts = computeLimitAlerts(currentLimits, usage, effectivePlan);

    for (const alert of alerts) {
      const key = `${workspaceId}:${alert.resource}:${alert.kind}`;
      if (warned.current.has(key)) continue;
      warned.current.add(key);

      toast.info(alert.message, effectivePlan === "free"
        ? { action: { label: "Ver planes", onPress: openPlans } }
        : undefined);
    }
  }, [workspaceId, usage, currentLimits, effectivePlan, toast]);

  return null;
}
