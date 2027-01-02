import { useEffect, useRef } from "react";
import { useBilling } from "@/features/billing/BillingProvider";
import { useToast } from "@/components/Toast";
import { computeLimitAlerts } from "@/features/billing/limitAlerts";
import { emitAppEvent } from "@/lib/appEvents";
import { PLAN_VIEW_EVENT } from "@/features/billing/upgrade";

/**
 * Host persistente (se monta fuera del AppShell por ruta, así sobrevive a
 * los cambios de ruta) que evalúa los límites del plan y lanza alertas de
 * toast cuando un recurso alcanza el 80 % ("cerca") o el 100 % ("límite")
 * de su cuota. Cada alerta se dispara una sola vez por sesión.
 */
export function LimitAlertHost() {
  const { usage, currentLimits, effectivePlan } = useBilling();
  const { toast } = useToast();
  const warned = useRef<Set<string>>(new Set());

  useEffect(() => {
    const alerts = computeLimitAlerts(currentLimits, usage, effectivePlan);
    const now = new Set<string>();

    for (const alert of alerts) {
      const key = `${alert.resource}:${alert.kind}`;
      now.add(key);
      if (warned.current.has(key)) continue;
      warned.current.add(key);

      toast.info(alert.message, {
        action: {
          label: "Cambiar a Pro",
          onPress: () => emitAppEvent(PLAN_VIEW_EVENT),
        },
      });
    }
  }, [usage, currentLimits, effectivePlan, toast]);

  return null;
}
