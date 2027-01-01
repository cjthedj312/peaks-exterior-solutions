// POST /api/booking — Validated booking & quote request submission
// Persists to D1 (`env.DB`) -> KV (`env.LEADS_KV`) -> Webhook (`env.LEADS_WEBHOOK_URL`),
// or returns `persistedTo: "unconfigured_fallback"` + `deliveryNotice` so leads are never silently dropped.

import {
  CONTACT_EMAIL,
  CONTACT_PHONE,
  DISCLAIMER,
  classifyTerritory,
  enforceSameOrigin,
  generateUuid,
  jsonResponse,
  readBoundedJson,
  validatePhotos
} from "../lib/pricing.js";

const MAX_BOOKING_BODY_BYTES = Math.ceil(1.6 * 1024 * 1024); // 1.6 MB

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

  const parsed = await readBoundedJson(request, MAX_BOOKING_BODY_BYTES);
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
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const service = typeof body.service === "string" ? body.service.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const quoteEstimate =
    typeof body.quote === "string"
      ? body.quote.trim().slice(0, 300)
      : typeof body.quoteEstimate === "string"
        ? body.quoteEstimate.trim().slice(0, 300)
        : "";
  const preferredDate =
    typeof body.preferredDate === "string" ? body.preferredDate.trim().slice(0, 60) : "";
  const preferredWindow =
    typeof body.preferredWindow === "string" ? body.preferredWindow.trim().slice(0, 80) : "";
  const paymentMethod =
    typeof body.paymentMethod === "string" ? body.paymentMethod.trim().slice(0, 40) : "";
  const referralCode =
    typeof body.referralCode === "string" ? body.referralCode.trim().slice(0, 80) : "";
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1500) : "";
  const sessionId =
    typeof body.sessionId === "string" ? body.sessionId.trim().slice(0, 120) : "";

  if (name.length < 2 || name.length > 120) {
    errors.name = "Please enter your full name (2–120 characters).";
  }
  if (address.length < 4 || address.length > 220) {
    errors.address = "Please enter your street address or neighborhood.";
  }
  if (!service || service.length > 160) {
    errors.service = "Please select a service or bundle.";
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

  const photoCheck = validatePhotos(body.photos);
  if (!photoCheck.ok) {
    errors.photos = photoCheck.error;
  }

  if (Object.keys(errors).length > 0) {
    return jsonResponse({ ok: false, errors }, 400);
  }

  const territory = classifyTerritory(address);
  const bookingId = `pkb_${generateUuid().replace(/-/g, "").slice(0, 12)}`;
  const createdAt = new Date().toISOString();

  // Bounded photo summary for D1/KV (keep metadata + bounded thumbnail slice)
  const boundedPhotos = photoCheck.photos.map((p) => ({
    name: p.name,
    mimeType: p.mimeType,
    sizeBytes: p.sizeBytes,
    hasImage: Boolean(p.dataUrl),
    thumbnailPreview: p.dataUrl ? p.dataUrl.slice(0, 4096) : null
  }));
  const photosJson = JSON.stringify(boundedPhotos);

  const record = {
    id: bookingId,
    createdAt,
    name,
    address,
    neighborhood: territory.neighborhood,
    inTargetTerritory: territory.inTargetTerritory,
    email: email || null,
    phone: phone || null,
    service,
    quoteEstimate: quoteEstimate || null,
    preferredDate: preferredDate || null,
    preferredWindow: preferredWindow || null,
    paymentMethod: paymentMethod || null,
    referralCode: referralCode || null,
    notes: notes || null,
    photos: boundedPhotos,
    sessionId: sessionId || null
  };

  let persistedTo = null;
  const webhookUrl = env?.LEADS_WEBHOOK_URL ? String(env.LEADS_WEBHOOK_URL).trim() : "";

  if (env?.DB && typeof env.DB.prepare === "function") {
    try {
      await env.DB.prepare(
        `INSERT INTO bookings (
          id, created_at, name, address, neighborhood, in_target_territory,
          email, phone, service, quote_estimate, preferred_date, preferred_window,
          payment_method, referral_code, notes, photos_json, session_id, source, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'booking_form', 'new')`
      )
        .bind(
          bookingId,
          createdAt,
          name,
          address,
          territory.neighborhood || null,
          territory.inTargetTerritory ? 1 : 0,
          email || null,
          phone || null,
          service,
          quoteEstimate || null,
          preferredDate || null,
          preferredWindow || null,
          paymentMethod || null,
          referralCode || null,
          notes || null,
          photosJson,
          sessionId || null
        )
        .run();
      persistedTo = "d1";
    } catch {
      persistedTo = null;
    }
  }

  if (!persistedTo && env?.LEADS_KV && typeof env.LEADS_KV.put === "function") {
    try {
      await env.LEADS_KV.put(`booking:${bookingId}`, JSON.stringify(record));
      persistedTo = "kv";
    } catch {
      persistedTo = null;
    }
  }

  if (webhookUrl) {
    const webhookPayload = {
      type: "booking",
      ...record,
      photos: boundedPhotos.map(({ name: pName, mimeType, sizeBytes }) => ({
        name: pName,
        mimeType,
        sizeBytes
      }))
    };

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
    bookingId,
    message: `Thanks, ${name}! Your ${service} request for ${address} has been logged.`,
    persistedTo: persistedTo || "unconfigured_fallback",
    territory,
    disclaimer: DISCLAIMER
  };

  if (!persistedTo) {
    responseBody.deliveryNotice = `Cloud lead storage is not yet connected on this preview. Please click "Send via Email" or "Copy Summary" to send your booking (${bookingId}) directly to ${CONTACT_EMAIL} or text/call ${CONTACT_PHONE} so nothing is missed.`;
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
