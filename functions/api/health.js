// GET /api/health — Capability readiness probe (booleans only, zero secrets)
import { jsonResponse } from "../lib/pricing.js";

export async function onRequestGet({ env = {} }) {
  const capabilities = {
    geminiConfigured: Boolean(env?.GEMINI_API_KEY && String(env.GEMINI_API_KEY).trim()),
    mapsConfigured: Boolean(env?.GOOGLE_MAPS_API_KEY && String(env.GOOGLE_MAPS_API_KEY).trim()),
    workersAiBound: Boolean(env?.AI && typeof env.AI.run === "function"),
    d1Bound: Boolean(env?.DB && typeof env.DB.prepare === "function"),
    kvBound: Boolean(env?.LEADS_KV && typeof env.LEADS_KV.put === "function"),
    webhookConfigured: Boolean(env?.LEADS_WEBHOOK_URL && String(env.LEADS_WEBHOOK_URL).trim()),
    quoteAgentBound: Boolean(
      (env?.QUOTE_AGENT && typeof env.QUOTE_AGENT.fetch === "function") ||
        (env?.QUOTE_AGENT_URL && String(env.QUOTE_AGENT_URL).trim())
    )
  };

  return jsonResponse(
    {
      ok: true,
      service: "peaks-exterior-solutions",
      capabilities
    },
    200
  );
}

export async function onRequest(context) {
  if (context.request.method === "GET") {
    return onRequestGet(context);
  }
  return jsonResponse({ ok: false, error: "Method not allowed." }, 405, {
    Allow: "GET"
  });
}
