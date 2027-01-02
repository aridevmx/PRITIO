import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { corsHeaders, handleCors } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/supabase-client.ts";
import { getStripe, resolveRedirectUrl } from "../_shared/stripe.ts";

function json(body: unknown, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

async function getAuthenticatedUser(req: Request) {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : authHeader;
  if (!token) return { user: null as null };
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return { user: null as null };
  return { user: data.user };
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405, req);
  }

  try {
    const stripe = getStripe();
    if (!stripe) {
      return json({ error: "El procesador de pagos no está configurado todavía." }, 500, req);
    }

    const { user } = await getAuthenticatedUser(req);
    if (!user) return json({ error: "No autorizado" }, 401, req);

    const body = (await req.json().catch(() => ({}))) as {
      workspaceId?: string;
      returnUrl?: string;
    };

    let customerId: string | null = null;

    if (body.workspaceId) {
      // Workspace permissions are required in addition to owning the Stripe
      // customer. The customer portal can display other subscriptions and invoices.
      const { data: member } = await supabaseAdmin
        .from("workspace_members")
        .select("role")
        .eq("workspace_id", body.workspaceId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (!member) {
        return json({ error: "No perteneces a este workspace" }, 403, req);
      }
      if (member.role !== "owner" && member.role !== "admin") {
        return json({ error: "Solo el propietario o un administrador puede abrir el portal." }, 403, req);
      }

      const { data: subscription, error: subscriptionError } = await supabaseAdmin
        .from("subscriptions")
        .select("stripe_subscription_id")
        .eq("workspace_id", body.workspaceId)
        .eq("plan", "pro")
        .maybeSingle();
      if (subscriptionError) throw subscriptionError;

      if (!subscription) {
        return json({
          error: "Este workspace todavía no tiene una suscripción Pro.",
          code: "no_subscription",
        }, 400, req);
      }

      if (!subscription.stripe_subscription_id) {
        return json({
          error: "Tu prueba Pro sigue activa. Usa «Activar Pro» para contratar el plan.",
          code: "no_customer",
        }, 400, req);
      }
      try {
        const sub = await stripe.subscriptions.retrieve(subscription.stripe_subscription_id);
        const stripeCustomerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
        const { data: profile, error: profileError } = await supabaseAdmin
          .from("profiles")
          .select("stripe_customer_id")
          .eq("id", user.id)
          .single();
        if (profileError) throw profileError;
        if (profile.stripe_customer_id !== stripeCustomerId) {
          return json({
            error: "Solo la cuenta que contrató la suscripción puede abrir su portal de pago.",
            code: "billing_customer_required",
          }, 403, req);
        }
        customerId = stripeCustomerId;
      } catch (err) {
        if ((err as { code?: string }).code !== "resource_missing") throw err;
      }
    } else {
      // Legacy callers without a workspace: fall back to the caller's customer.
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("stripe_customer_id")
        .eq("id", user.id)
        .single();
      customerId = (profile?.stripe_customer_id as string | null | undefined) ?? null;
    }

    if (!customerId) {
      return json({
        error: "Este workspace todavía no tiene un cliente de pago.",
        code: "no_customer",
      }, 400, req);
    }

    const returnUrl = resolveRedirectUrl(body.returnUrl, "");

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });

    return json({ url: session.url ?? null }, 200, req);
  } catch (err) {
    console.error("stripe-portal error:", err);
    return json({ error: "No se pudo abrir el portal de pago." }, 500, req);
  }
});
