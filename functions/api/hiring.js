// POST /api/hiring — Validated student/crew hiring application submission
// Persists to D1 (`env.DB`) -> KV (`env.LEADS_KV`) -> Webhook (`env.LEADS_WEBHOOK_URL`),
// or returns `persistedTo: "unconfigured_fallback"` + `deliveryNotice`.

import {
  CONTACT_EMAIL,
  CONTACT_PHONE,
  enforceSameOrigin,
  generateUuid,
  jsonResponse,
  readBoundedJson
} from "../lib/pricing.js";

const MAX_HIRING_BODY_BYTES = 32 * 1024; // 32 KB

function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val);
}

function digitCount(val) {
  return val.replace(/\D/g, "").length;
}

async function sendWebhook(webhookUrl, payload) {
  if (!webhookUrl) return false;
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function onRequestPost(context) {
  const { request, env = {} } = context;

  const originRejection = enforceSameOrigin(request);
  if (originRejection) return originRejection;

  const parsed = await readBoundedJson(request, MAX_HIRING_BODY_BYTES);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;

  // Honeypot guard
  if (body.company_website && String(body.company_website).trim().length > 0) {
    return jsonResponse(
      { ok: false, errors: { company_website: "Invalid submission." } },
      400
    );
  }

  const errors = {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const neighborhood =
    typeof body.neighborhood === "string" ? body.neighborhood.trim().slice(0, 120) : "";
  const availability = Array.isArray(body.availability)
    ? body.availability.map((v) => String(v).trim()).filter(Boolean).join(", ")
    : typeof body.availability === "string"
      ? body.availability.trim()
      : "";
  const ageGroup =
    typeof body.ageGroup === "string" ? body.ageGroup.trim().slice(0, 60) : "";
  const rawTransportation =
    typeof body.transportation === "string"
      ? body.transportation
      : typeof body.transport === "string"
        ? body.transport
        : "";
  const transportation = rawTransportation.trim().slice(0, 160);
  const experience =
    typeof body.experience === "string" ? body.experience.trim().slice(0, 600) : "";
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1000) : "";
  const parentApproved = body.parentApproved === true;

  if (name.length < 2 || name.length > 120) {
    errors.name = "Please enter your name (2–120 characters).";
  }

  const hasEmail = email.length > 0;
  const hasPhone = phone.length > 0;
  if (!hasEmail && !hasPhone) {
    errors.contact = "Please provide an email address or phone number.";
  } else {
    if (hasEmail && !isValidEmail(email)) {
      errors.email = "Please enter a valid email address.";
    }
    if (hasPhone && digitCount(phone) < 7) {
      errors.phone = "Please enter a valid phone number (at least 7 digits).";
    }
  }

  if (!availability || availability.length < 2) {
    errors.availability = "Please share your weekly or weekend availability.";
  }

  if (!parentApproved) {
    errors.parentApproved =
      "Please confirm student/parent-approved safety and ground-level residential work scope.";
  }

  if (Object.keys(errors).length > 0) {
    return jsonResponse({ ok: false, errors }, 400);
  }

  const applicationId = `pkh_${generateUuid().replace(/-/g, "").slice(0, 12)}`;
  const createdAt = new Date().toISOString();

  const record = {
    id: applicationId,
    createdAt,
    name,
    email: email || null,
    phone: phone || null,
    neighborhood: neighborhood || null,
    availability,
    ageGroup: ageGroup || null,
    parentApproved,
    transportation: transportation || null,
    experience: experience || null,
    notes: notes || null
  };

  let persistedTo = null;
  const webhookUrl = env?.LEADS_WEBHOOK_URL ? String(env.LEADS_WEBHOOK_URL).trim() : "";

  if (env?.DB && typeof env.DB.prepare === "function") {
    try {
      await env.DB.prepare(
        `INSERT INTO hiring_applications (
          id, created_at, name, email, phone, neighborhood, availability,
          age_group, parent_approved, transportation, experience, notes, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`
      )
        .bind(
          applicationId,
          createdAt,
          name,
          email || null,
          phone || null,
          neighborhood || null,
          availability,
          ageGroup || null,
          parentApproved ? 1 : 0,
          transportation || null,
          experience || null,
          notes || null
        )
        .run();
      persistedTo = "d1";
    } catch {
      persistedTo = null;
    }
  }

  if (!persistedTo && env?.LEADS_KV && typeof env.LEADS_KV.put === "function") {
    try {
      await env.LEADS_KV.put(`hiring:${applicationId}`, JSON.stringify(record));
      persistedTo = "kv";
    } catch {
      persistedTo = null;
    }
  }

  if (webhookUrl) {
    const webhookPayload = { type: "hiring", ...record };
    if (persistedTo && typeof context.waitUntil === "function") {
      context.waitUntil(sendWebhook(webhookUrl, webhookPayload));
    } else {
      const sent = await sendWebhook(webhookUrl, webhookPayload);
      if (!persistedTo && sent) {
        persistedTo = "webhook";
      }
    }
  }

  const responseBody = {
    ok: true,
    applicationId,
    message: `Thanks for applying, ${name}! Our Peaks crew leads will review your availability and follow up soon.`,
    persistedTo: persistedTo || "unconfigured_fallback"
  };

  if (!persistedTo) {
    responseBody.deliveryNotice = `Cloud lead storage is not yet connected on this preview. Please click "Send via Email" or "Copy Summary" to send your crew application (${applicationId}) directly to ${CONTACT_EMAIL} or text/call ${CONTACT_PHONE}.`;
  }

  return jsonResponse(responseBody, 201);
}

export async function onRequest(context) {
  if (context.request.method === "POST") {
    return onRequestPost(context);
  }
  return jsonResponse({ ok: false, error: "Method not allowed." }, 405, {
    Allow: "POST"
  });
}
