import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Stripe from "stripe";
import { PERMISSIVE_CORS_HEADERS, handleCors } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/supabase-client.ts";
import { getStripe, mapStripeStatus } from "../_shared/stripe.ts";

const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...PERMISSIVE_CORS_HEADERS, "Content-Type": "application/json" },
  });
}

async function syncProSubscription(
  userId: string,
  workspaceId: string,
  status: string,
  currentPeriodEnd?: number | null,
  quantity: number = 1,
  trialEndsAt?: number | null,
  stripeSubscriptionId?: string | null,
) {
  // A late `deleted` event from a subscription the workspace already replaced
  // must not cancel the new one.
  if (status === "canceled" && stripeSubscriptionId) {
    const { data: current, error: lookupError } = await supabaseAdmin
      .from("subscriptions")
      .select("stripe_subscription_id")
      .eq("workspace_id", workspaceId)
      .eq("plan", "pro")
      .maybeSingle();
    if (lookupError) throw lookupError;
    const stored = current?.stripe_subscription_id as string | null | undefined;
    if (stored && stored !== stripeSubscriptionId) return;
  }

  const { error } = await supabaseAdmin.rpc("upsert_subscription", {
    p_user_id: userId,
    p_workspace_id: workspaceId,
    p_plan: "pro",
    p_period_end: currentPeriodEnd ? new Date(currentPeriodEnd * 1000).toISOString() : null,
    p_status: status,
    p_quantity: quantity,
    p_trial_ends_at: trialEndsAt ? new Date(trialEndsAt * 1000).toISOString() : null,
    p_stripe_subscription_id: stripeSubscriptionId ?? null,
  });
  if (error) throw error;
}

/** Subscription quantity: stripe_subscription.quantity or the first item's. */
function subscriptionQuantity(subscription: Stripe.Subscription): number {
  const q = subscription.items.data[0]?.quantity ?? 1;
  return Math.max(1, Number(q));
}

/** `current_period_end` moved to subscription items in newer API versions. */
function subscriptionPeriodEnd(subscription: Stripe.Subscription): number | null {
  const legacy = (subscription as unknown as { current_period_end?: number })
    .current_period_end;
  const item = subscription.items.data[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  return legacy ?? item?.current_period_end ?? null;
}

/** `invoice.subscription` moved to `invoice.parent` in newer API versions. */
function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const legacy = (invoice as unknown as {
    subscription?: string | { id: string };
  }).subscription;
  if (typeof legacy === "string") return legacy;
  if (legacy && typeof legacy === "object") return legacy.id;

  const parent = (invoice as unknown as {
    parent?: {
      subscription_details?: { subscription?: string | { id: string } };
    };
  }).parent;
  const nested = parent?.subscription_details?.subscription;
  if (typeof nested === "string") return nested;
  if (nested && typeof nested === "object") return nested.id;
  return null;
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req, PERMISSIVE_CORS_HEADERS);
  if (cors) return cors;

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const stripe = getStripe();
  if (!stripe) {
    return json({ error: "Stripe no configurado" }, 500);
  }
  if (!WEBHOOK_SECRET) {
    return json({ error: "STRIPE_WEBHOOK_SECRET no configurado" }, 500);
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return json({ error: "Firma faltante" }, 400);
  }

  let event: Stripe.Event;
  try {
    const payload = await req.text();
    event = await stripe.webhooks.constructEventAsync(payload, signature, WEBHOOK_SECRET, undefined, Stripe.createSubtleCryptoProvider());
  } catch (err) {
    console.error("stripe-webhook signature error:", err);
    return json({ error: "Firma inválida" }, 400);
  }

  try {
    let subscription: Stripe.Subscription | null = null;
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (typeof session.subscription === "string") {
          subscription = await stripe.subscriptions.retrieve(session.subscription);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const eventSubscription = event.data.object as Stripe.Subscription;
        subscription = await stripe.subscriptions.retrieve(eventSubscription.id);
        break;
      }
      case "customer.subscription.deleted":
        subscription = event.data.object as Stripe.Subscription;
        break;
      case "invoice.payment_failed": {
        const subscriptionId = invoiceSubscriptionId(event.data.object as Stripe.Invoice);
        if (subscriptionId) subscription = await stripe.subscriptions.retrieve(subscriptionId);
        break;
      }
    }

    if (subscription && subscription.status !== "incomplete" && subscription.status !== "incomplete_expired") {
      const { user_id: userId, workspace_id: workspaceId } = subscription.metadata;
      if (userId && workspaceId) {
        await syncProSubscription(
          userId,
          workspaceId,
          mapStripeStatus(subscription.status),
          subscriptionPeriodEnd(subscription),
          subscriptionQuantity(subscription),
          subscription.trial_end,
          subscription.id,
        );
      }
    }

    return json({ received: true });
  } catch (err) {
    console.error("stripe-webhook handling error:", err);
    return json({ error: err instanceof Error ? err.message : "Error procesando evento" }, 500);
  }
});
