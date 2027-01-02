// POST /api/chat — Peaks Exterior Solutions AI Quote & Lead Qualification Endpoint
// Delegates to Cloudflare Agents DO (`QUOTE_AGENT` / `QUOTE_AGENT_URL`) when configured,
// with full native Pages execution + Gemini -> Workers AI -> deterministic pricing.js fallback.

import {
  CONTACT_EMAIL,
  CONTACT_PHONE,
  DISCLAIMER,
  SERVICE_CATALOG,
  buildGoogleMapsUrl,
  buildQuoteEstimate,
  classifyTerritory,
  enforceSameOrigin,
  extractQualification,
  generateUuid,
  getRequestedPhotos,
  jsonResponse,
  readBoundedJson,
  validatePhotos
} from "../lib/pricing.js";

const MAX_CHAT_BODY_BYTES = Math.ceil(1.6 * 1024 * 1024); // 1.6 MB

function uint8ToBase64(bytes) {
  if (typeof btoa !== "function") return "";
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

function buildPriorStateFromHistory(history, context) {
  const prior = {
    leadName: context?.leadName || context?.name || null,
    address: null,
    inServiceArea: null,
    service: null,
    details: {},
    missingFields: [],
    stage: "greeting"
  };

  if (!Array.isArray(history)) return prior;

  let current = prior;
  for (const turn of history.slice(-12)) {
    if (!turn || typeof turn !== "object") continue;
    if (turn.role === "user" && typeof turn.content === "string") {
      current = extractQualification(turn.content, current, {});
    }
  }
  return current;
}

async function lookupGoogleMaps(address, apiKey) {
  const territory = classifyTerritory(address);
  if (!address) {
    return {
      mapContext: {
        lookupStatus: "unprovided",
        formattedAddress: null,
        neighborhood: null,
        inTargetTerritory: false,
        serviceZone: null,
        googleMapsUrl: null,
        streetViewAvailable: false,
        streetViewProxyPath: null
      },
      streetViewInline: null
    };
  }

  if (!apiKey) {
    return {
      mapContext: {
        lookupStatus: "area_fallback",
        formattedAddress: address,
        neighborhood: territory.neighborhood,
        inTargetTerritory: territory.inTargetTerritory,
        serviceZone: territory.inTargetTerritory
          ? "residential_core"
          : "commercial_or_extended",
        googleMapsUrl: buildGoogleMapsUrl(address),
        streetViewAvailable: false,
        streetViewProxyPath: null
      },
      streetViewInline: null
    };
  }

  try {
    const hasRegionHint = /\b(co|colorado|denver|pueblo|boulder|aurora|monument|fountain|\d{5})\b/i.test(address);
    const geocodeQuery = hasRegionHint ? address : `${address}, Colorado Springs, CO`;

    const geoUrl = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    geoUrl.searchParams.set("address", geocodeQuery);
    geoUrl.searchParams.set("key", apiKey);

    const geoRes = await fetch(geoUrl.toString());
    let formattedAddress = address;
    if (geoRes.ok) {
      const geoData = await geoRes.json();
      const first = Array.isArray(geoData?.results) ? geoData.results[0] : null;
      if (first?.formatted_address) {
        formattedAddress = first.formatted_address;
      }
    }

    const updatedTerritory = classifyTerritory(`${address} ${formattedAddress}`);

    const metaUrl = new URL("https://maps.googleapis.com/maps/api/streetview/metadata");
    metaUrl.searchParams.set("location", formattedAddress);
    metaUrl.searchParams.set("source", "outdoor");
    metaUrl.searchParams.set("key", apiKey);

    let streetViewAvailable = false;
    let streetViewInline = null;

    const metaRes = await fetch(metaUrl.toString());
    if (metaRes.ok) {
      const metaData = await metaRes.json();
      if (metaData && metaData.status === "OK") {
        streetViewAvailable = true;
        // Fetch Street View image server-side for multimodal Gemini context if needed
        try {
          const svImgUrl = new URL("https://maps.googleapis.com/maps/api/streetview");
          svImgUrl.searchParams.set("size", "640x400");
          svImgUrl.searchParams.set("location", formattedAddress);
          svImgUrl.searchParams.set("source", "outdoor");
          svImgUrl.searchParams.set("return_error_code", "true");
          svImgUrl.searchParams.set("key", apiKey);
          const svRes = await fetch(svImgUrl.toString());
          if (svRes.ok) {
            const buf = await svRes.arrayBuffer();
            const b64 = uint8ToBase64(new Uint8Array(buf));
            if (b64) {
              streetViewInline = {
                mimeType: svRes.headers.get("Content-Type") || "image/jpeg",
                data: b64
              };
            }
          }
        } catch {
          streetViewInline = null;
        }
      }
    }

    const resolvedInTarget =
      updatedTerritory.inTargetTerritory || territory.inTargetTerritory;
    return {
      mapContext: {
        lookupStatus: "google_maps",
        formattedAddress,
        neighborhood: updatedTerritory.neighborhood || territory.neighborhood,
        inTargetTerritory: resolvedInTarget,
        serviceZone: resolvedInTarget
          ? "residential_core"
          : "commercial_or_extended",
        googleMapsUrl: buildGoogleMapsUrl(formattedAddress),
        streetViewAvailable,
        streetViewProxyPath: streetViewAvailable
          ? `/api/streetview?address=${encodeURIComponent(formattedAddress)}`
          : null
      },
      streetViewInline
    };
  } catch {
    return {
      mapContext: {
        lookupStatus: "area_fallback",
        formattedAddress: address,
        neighborhood: territory.neighborhood,
        inTargetTerritory: territory.inTargetTerritory,
        serviceZone: territory.inTargetTerritory
          ? "residential_core"
          : "commercial_or_extended",
        googleMapsUrl: buildGoogleMapsUrl(address),
        streetViewAvailable: false,
        streetViewProxyPath: null
      },
      streetViewInline: null
    };
  }
}

function buildSystemInstruction(qualificationState, quoteEstimate, mapContext, requestedPhotos) {
  return [
    "You are the Peaks Exterior Solutions Quote Assistant for Colorado Springs, CO (Wolf Ranch, Powers Corridor, Research Pkwy, Briargate, Cordera; core residential ZIPs 80924, 80920, 80921, 80927, 80908).",
    "Brand tone & services: Quick, clean & easy — fast, reliable exterior care using concrete-safe calcium/magnesium chloride ice melt and plain-water stormwater-friendly pressure washing. We handle residential properties in our core circle, exterior care products (5-gal concrete-safe ice-melt buckets, perimeter salt strips, oil-stain concrete treatments), AND Commercial / HOA / extended-area custom quotes (HOAs, storefronts, parking lots, and larger properties). Payments: Cash, Check, Venmo, or Zelle.",
    "STRICT RULES:",
    '1. Every service, product, add-on, or plan price you mention MUST include "Starting at" (e.g., "Starting at $35", "Starting at $25 new / Starting at $18 refill", "Starting at $179/mo"). Note: neighbor referral credit is "$15 off for both neighbors".',
    `2. Always include this exact disclaimer verbatim at the end: "${DISCLAIMER}"`,
    `3. NEVER invent street addresses, customer reviews, or testimonials. Direct customers to /booking.html, call/text ${CONTACT_PHONE}, or email ${CONTACT_EMAIL}.`,
    `4. Keep responses concise (3-5 sentences), sharp, friendly, and ask for 2-3 specific area photos when helpful. If mapContext.inTargetTerritory is false OR the user asks about a commercial/HOA/parking lot/business/large property, clearly frame it as outside our standard residential circle (Wolf Ranch, Powers Corridor & Research Pkwy in Colorado Springs) and eligible for an Extended / Commercial Custom Quote via ${CONTACT_PHONE} or ${CONTACT_EMAIL}.`,
    `Current catalog summary: Snow (${SERVICE_CATALOG.core.snow.rangeLabel}); Driveway Wash (${SERVICE_CATALOG.core.wash.rangeLabel}); Trash Bins (${SERVICE_CATALOG.core.bins.rangeLabel}); Lawn (${SERVICE_CATALOG.core.lawn.rangeLabel}); Cleanup (${SERVICE_CATALOG.core.cleanup.rangeLabel}); All-Season Bundle (${SERVICE_CATALOG.plans.bundle.rangeLabel}); Products (5-gal concrete-safe ice-melt bucket ${SERVICE_CATALOG.products.ice_melt_bucket.rangeLabel}; perimeter salt strips ${SERVICE_CATALOG.products.salt_strip.rangeLabel}; oil-stain concrete treatments ${SERVICE_CATALOG.products.oil_treatment.rangeLabel}); Commercial / HOA (${SERVICE_CATALOG.commercial.rangeLabel}).`,
    `Current qualification state: ${JSON.stringify(qualificationState)}`,
    `Current quote estimate: ${JSON.stringify(quoteEstimate)}`,
    `Address & map context: ${JSON.stringify(mapContext)}`,
    `Recommended area photos to request: ${JSON.stringify(requestedPhotos)}`
  ].join("\n");
}

function enforceReplyIntegrity(rawReply, quoteEstimate) {
  let text = typeof rawReply === "string" ? rawReply.trim() : "";
  if (!text) return "";

  // Ensure any bare $ price mentions are safely framed if needed, and always include verbatim disclaimer.
  if (!text.includes("Starting at") && text.includes("$")) {
    text = `${quoteEstimate.serviceLabel}: ${quoteEstimate.rangeLabel}.\n\n${text}`;
  }
  if (!text.includes(DISCLAIMER)) {
    text = `${text}\n\n${DISCLAIMER}`;
  }
  return text;
}

async function callGemini({
  apiKey,
  systemInstruction,
  history,
  message,
  photos,
  streetViewInline
}) {
  const contents = [];
  if (Array.isArray(history)) {
    for (const turn of history.slice(-8)) {
      if (!turn || typeof turn.content !== "string" || !turn.content.trim()) continue;
      contents.push({
        role: turn.role === "assistant" ? "model" : "user",
        parts: [{ text: turn.content.trim().slice(0, 1500) }]
      });
    }
  }

  const userParts = [{ text: message }];
  for (const photo of photos) {
    if (photo.base64Data && photo.mimeType) {
      userParts.push({
        inlineData: {
          mimeType: photo.mimeType,
          data: photo.base64Data
        }
      });
    }
  }
  if (streetViewInline?.data && streetViewInline?.mimeType) {
    userParts.push({
      inlineData: {
        mimeType: streetViewInline.mimeType,
        data: streetViewInline.data
      }
    });
  }

  contents.push({ role: "user", parts: userParts });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 420
      }
    })
  });

  if (!res.ok) return null;
  const data = await res.json();
  const candidateText = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || "")
    .join("")
    .trim();
  return candidateText || null;
}

async function callWorkersAi({ aiBinding, systemInstruction, history, message }) {
  const messages = [{ role: "system", content: systemInstruction }];
  if (Array.isArray(history)) {
    for (const turn of history.slice(-8)) {
      if (!turn || typeof turn.content !== "string" || !turn.content.trim()) continue;
      messages.push({
        role: turn.role === "assistant" ? "assistant" : "user",
        content: turn.content.trim().slice(0, 1500)
      });
    }
  }
  messages.push({ role: "user", content: message });

  const result = await aiBinding.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
    messages,
    max_tokens: 420
  });
  const text =
    typeof result?.response === "string"
      ? result.response.trim()
      : typeof result?.result?.response === "string"
        ? result.result.response.trim()
        : typeof result?.choices?.[0]?.message?.content === "string"
          ? result.choices[0].message.content.trim()
          : "";
  return text || null;
}

function isDirectContactQuestion(message) {
  if (typeof message !== "string") return false;
  return /\b(phone|number|call|text|email|reach|contact|talk to)\b/i.test(message);
}

function buildTerritoryDisclosure(address, mapContext) {
  const displayAddr = mapContext.formattedAddress || address;
  if (!displayAddr) return "";
  if (mapContext.inTargetTerritory) {
    return `Great news—${mapContext.neighborhood || displayAddr} is right inside our standard Wolf Ranch / Powers & Research residential service zone.`;
  }
  return `Note: ${displayAddr} is outside our standard residential circle (Wolf Ranch, Powers Corridor & Research Pkwy in Colorado Springs — 80924/80920/80921/80927/80908), so it's eligible for an Extended / Commercial Custom Quote. Call/text ${CONTACT_PHONE} or email ${CONTACT_EMAIL} for a quick, easy custom estimate.`;
}

function buildFallbackReply({
  userMessage,
  qualificationState,
  quoteEstimate,
  mapContext,
  requestedPhotos,
  photoCount
}) {
  const parts = [];
  const greetingPrefix = qualificationState.leadName
    ? `Hi ${qualificationState.leadName}! `
    : "";
  const wantsContact = isDirectContactQuestion(userMessage);
  const directContactLine = `You can reach Peaks Exterior Solutions directly by call/text at ${CONTACT_PHONE} or email at ${CONTACT_EMAIL}, or submit a request anytime at /booking.html.`;
  const hasAddress = Boolean(qualificationState.address);
  const outOfArea = hasAddress && !mapContext.inTargetTerritory;

  if (qualificationState.stage === "greeting") {
    if (wantsContact) {
      parts.push(`${greetingPrefix}${directContactLine}`);
    } else {
      parts.push(
        `${greetingPrefix}Welcome to Peaks Exterior Solutions! We provide quick, clean & easy exterior care across Wolf Ranch, Powers Corridor, Research Pkwy, Briargate, and surrounding Colorado Springs (80924), plus Extended & Commercial / HOA custom quotes.`
      );
    }
    parts.push(
      `Popular options: Snow Shoveling (${SERVICE_CATALOG.core.snow.introPrice}), Driveway Pressure Washing (${SERVICE_CATALOG.core.wash.introPrice}), Trash Bin Sanitizing (${SERVICE_CATALOG.core.bins.introPrice}), Lawn Mowing (${SERVICE_CATALOG.core.lawn.introPrice}), 5-Gal Ice-Melt Buckets (${SERVICE_CATALOG.products.ice_melt_bucket.rangeLabel}), All-Season Bundle (${SERVICE_CATALOG.plans.bundle.rangeLabel}), and Commercial / HOA custom quotes.`
    );
    if (!wantsContact) {
      parts.push(
        "Which service or product do you need, and what is your street address or ZIP?"
      );
    }
  } else if (qualificationState.stage === "qualifying") {
    if (wantsContact) {
      parts.push(`${greetingPrefix}${directContactLine}`);
    }
    if (hasAddress) {
      parts.push(`${wantsContact ? "" : greetingPrefix}${buildTerritoryDisclosure(qualificationState.address, mapContext)}`);
      parts.push(
        `Which exterior care option are you looking for today (Snow Starting at $35, Driveway Wash Starting at $99, Trash Bins Starting at $29, Lawn Mowing Starting at $39, Cleanup Starting at $119, Ice-Melt Bucket Starting at $25 new / Starting at $18 refill, All-Season Bundle Starting at $179/mo, or Commercial / HOA custom quote)?`
      );
    } else {
      parts.push(
        `${wantsContact ? "" : greetingPrefix}Got it—you're interested in ${quoteEstimate.serviceLabel} (${quoteEstimate.rangeLabel}).`
      );
      parts.push(
        "What is your street address or ZIP (for example, Wolf Ranch 80924) so we can check your zone and tailor your estimate?"
      );
    }
  } else if (qualificationState.stage === "photo_request") {
    if (wantsContact) {
      parts.push(`${greetingPrefix}${directContactLine}`);
    }
    const territoryNote = buildTerritoryDisclosure(qualificationState.address, mapContext);
    parts.push(
      `${wantsContact ? "" : greetingPrefix}${territoryNote} For ${quoteEstimate.serviceLabel}, pricing is ${quoteEstimate.rangeLabel}.`
    );
    if (!outOfArea && qualificationState.service !== "commercial") {
      parts.push(
        `To lock in an accurate quote quickly, share a couple details (driveway size/slope, snow depth, bin count, or lot size) or upload up to 3 area photos: (1) ${requestedPhotos[0]}; (2) ${requestedPhotos[1]}.`
      );
    } else if (qualificationState.service === "commercial" || outOfArea) {
      parts.push(
        `For a fast Extended / Commercial custom quote, share 2–3 site photos here or reach us directly at ${CONTACT_PHONE} / ${CONTACT_EMAIL}.`
      );
    }
  } else if (qualificationState.stage === "ready_to_book") {
    if (outOfArea) {
      parts.push(`${greetingPrefix}${buildTerritoryDisclosure(qualificationState.address, mapContext)}`);
    }
    parts.push(
      `${outOfArea ? "" : greetingPrefix}Your ${quoteEstimate.serviceLabel} estimate is ${quoteEstimate.rangeLabel} for ${mapContext.formattedAddress || qualificationState.address}.`
    );
    if (photoCount > 0) {
      parts.push(
        `We received your ${photoCount} area photo(s) and added them to your quote notes. Click "Continue to Booking" or call/text ${CONTACT_PHONE} (${CONTACT_EMAIL}) to lock in your time window.`
      );
    } else {
      parts.push(
        `You can attach up to 3 photos on /booking.html (${requestedPhotos[0]}), click "Continue to Booking", or call/text ${CONTACT_PHONE} (${CONTACT_EMAIL}).`
      );
    }
  } else {
    // stage === "quoted"
    if (wantsContact) {
      parts.push(`${greetingPrefix}${directContactLine}`);
    }
    if (outOfArea) {
      parts.push(`${wantsContact ? "" : greetingPrefix}${buildTerritoryDisclosure(qualificationState.address, mapContext)}`);
    }
    parts.push(
      `${wantsContact || outOfArea ? "" : greetingPrefix}Here is your ${quoteEstimate.serviceLabel} estimate for ${mapContext.formattedAddress || qualificationState.address}: ${quoteEstimate.rangeLabel}.`
    );
    if (!wantsContact && photoCount > 0) {
      parts.push(
        `Thanks for sharing ${photoCount} area photo(s)—our crew will review those details before confirming final pricing.`
      );
    } else if (!wantsContact) {
      parts.push(
        `If you'd like to upload area photos (${requestedPhotos[0]}; ${requestedPhotos[1]}), attach them here or say "ready to book" to prefill our booking form.`
      );
    }
  }

  parts.push(DISCLAIMER);
  return parts.filter(Boolean).join("\n\n");
}

function buildBookingPrefill(qualificationState, quoteEstimate, mapContext, requestedPhotos) {
  const details = qualificationState.details || {};
  const noteParts = [];
  if (mapContext.neighborhood) noteParts.push(`Area: ${mapContext.neighborhood}`);
  if (details.drivewaySize) noteParts.push(`Driveway: ${details.drivewaySize}`);
  if (details.snowDepth) noteParts.push(`Snow depth: ${details.snowDepth}`);
  if (details.slope) noteParts.push(`Slope: ${details.slope}`);
  if (details.bins !== null && details.bins !== undefined) {
    noteParts.push(`Bins: ${details.bins}`);
  }
  if (details.lotSize) noteParts.push(`Lot: ${details.lotSize}`);

  return {
    name: qualificationState.leadName || "",
    address: mapContext.formattedAddress || qualificationState.address || "",
    service: quoteEstimate.serviceLabel,
    quote: quoteEstimate.rangeLabel,
    notes: noteParts.join(" | "),
    requestedPhotos
  };
}

async function logChatLeadToD1(env, payload) {
  if (!env?.DB || typeof env.DB.prepare !== "function") return;
  try {
    const id = `pkl_${generateUuid().replace(/-/g, "").slice(0, 12)}`;
    const now = new Date().toISOString();
    const qs = payload.qualificationState;
    const qe = payload.quoteEstimate;
    await env.DB.prepare(
      `INSERT INTO chat_leads (
        id, session_id, created_at, updated_at, lead_name, address, neighborhood,
        in_service_area, service, stage, quote_label, starting_at,
        details_json, map_context_json, last_message, mode
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id) DO UPDATE SET
        updated_at = excluded.updated_at,
        lead_name = COALESCE(excluded.lead_name, chat_leads.lead_name),
        address = COALESCE(excluded.address, chat_leads.address),
        neighborhood = COALESCE(excluded.neighborhood, chat_leads.neighborhood),
        in_service_area = COALESCE(excluded.in_service_area, chat_leads.in_service_area),
        service = COALESCE(excluded.service, chat_leads.service),
        stage = excluded.stage,
        quote_label = excluded.quote_label,
        starting_at = excluded.starting_at,
        details_json = excluded.details_json,
        map_context_json = excluded.map_context_json,
        last_message = excluded.last_message,
        mode = excluded.mode`
    )
      .bind(
        id,
        payload.sessionId,
        now,
        now,
        qs.leadName || null,
        qs.address || null,
        payload.mapContext?.neighborhood || null,
        qs.inServiceArea === true ? 1 : qs.inServiceArea === false ? 0 : null,
        qs.service || null,
        qs.stage,
        qe.rangeLabel,
        qe.startingAt,
        JSON.stringify(qs.details || {}),
        JSON.stringify(payload.mapContext || {}),
        payload.userMessage.slice(0, 500),
        payload.mode
      )
      .run();
  } catch {
    // Non-fatal logging
  }
}

async function tryDelegateToQuoteAgent(env, sessionId, normalizedPayload) {
  const hasBinding = env?.QUOTE_AGENT && typeof env.QUOTE_AGENT.fetch === "function";
  const agentUrl = env?.QUOTE_AGENT_URL ? String(env.QUOTE_AGENT_URL).trim() : "";
  if (!hasBinding && !agentUrl) return null;

  const targetUrl = hasBinding
    ? `https://quote-agent.internal/agents/quote-agent/${encodeURIComponent(sessionId)}`
    : `${agentUrl.replace(/\/$/, "")}/agents/quote-agent/${encodeURIComponent(sessionId)}`;

  try {
    const req = new Request(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(normalizedPayload)
    });
    const res = hasBinding ? await env.QUOTE_AGENT.fetch(req) : await fetch(req);
    if (!res.ok) return null;
    const data = await res.json();
    if (data && typeof data.reply === "string" && data.quoteEstimate && data.qualificationState) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function onRequestPost(context) {
  const { request, env = {} } = context;

  const originRejection = enforceSameOrigin(request);
  if (originRejection) return originRejection;

  const parsed = await readBoundedJson(request, MAX_CHAT_BODY_BYTES);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;

  // Honeypot guard
  if (body.company_website && String(body.company_website).trim().length > 0) {
    return jsonResponse(
      { ok: false, error: "Invalid submission." },
      400
    );
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 2000) {
    return jsonResponse(
      { ok: false, error: "A message between 1 and 2000 characters is required." },
      400
    );
  }

  const sessionId =
    typeof body.sessionId === "string" && body.sessionId.trim()
      ? body.sessionId.trim().slice(0, 120)
      : generateUuid();

  const history = Array.isArray(body.history) ? body.history : [];
  const rawContext = body.context && typeof body.context === "object" ? body.context : {};

  const photoCheck = validatePhotos(rawContext.photos);
  if (!photoCheck.ok) {
    return jsonResponse({ ok: false, error: photoCheck.error }, 400);
  }

  const sanitizedContext = {
    ...rawContext,
    photos: photoCheck.photos
  };

  const normalizedPayload = {
    sessionId,
    message,
    history,
    priorState: body.priorState && typeof body.priorState === "object" ? body.priorState : null,
    context: {
      ...rawContext,
      photos: photoCheck.photos.map((p) => ({
        name: p.name,
        mimeType: p.mimeType,
        sizeBytes: p.sizeBytes,
        dataUrl: p.dataUrl
      }))
    }
  };

  // Delegate to Cloudflare Agents Durable Object Worker when bound/configured
  const agentResponse = await tryDelegateToQuoteAgent(env, sessionId, normalizedPayload);
  if (agentResponse) {
    const agentLogPromise = logChatLeadToD1(env, {
      sessionId: agentResponse.sessionId || sessionId,
      qualificationState: agentResponse.qualificationState,
      quoteEstimate: agentResponse.quoteEstimate,
      mapContext: agentResponse.mapContext,
      userMessage: message,
      mode: agentResponse.mode || "quote-agent"
    });
    if (typeof context.waitUntil === "function") {
      context.waitUntil(agentLogPromise);
    } else {
      await agentLogPromise;
    }
    return jsonResponse(agentResponse, 200);
  }

  // Native Cloudflare Pages execution
  const priorState =
    normalizedPayload.priorState || buildPriorStateFromHistory(history, sanitizedContext);
  const qualificationState = extractQualification(message, priorState, sanitizedContext);
  const quoteEstimate = buildQuoteEstimate(qualificationState);
  const requestedPhotos = getRequestedPhotos(qualificationState.service);

  const mapsApiKey = env?.GOOGLE_MAPS_API_KEY
    ? String(env.GOOGLE_MAPS_API_KEY).trim()
    : "";
  const { mapContext, streetViewInline } = await lookupGoogleMaps(
    qualificationState.address,
    mapsApiKey
  );

  // Sync inServiceArea with mapContext if geocoding clarified territory
  if (qualificationState.address) {
    qualificationState.inServiceArea = mapContext.inTargetTerritory;
  }

  const systemInstruction = buildSystemInstruction(
    qualificationState,
    quoteEstimate,
    mapContext,
    requestedPhotos
  );

  let mode = "fallback";
  let reply = "";

  const geminiKey = env?.GEMINI_API_KEY ? String(env.GEMINI_API_KEY).trim() : "";
  if (geminiKey) {
    try {
      const geminiReply = await callGemini({
        apiKey: geminiKey,
        systemInstruction,
        history,
        message,
        photos: photoCheck.photos,
        streetViewInline
      });
      if (geminiReply) {
        reply = enforceReplyIntegrity(geminiReply, quoteEstimate);
        mode = "gemini";
      }
    } catch {
      reply = "";
    }
  }

  if (!reply && env?.AI && typeof env.AI.run === "function") {
    try {
      const aiReply = await callWorkersAi({
        aiBinding: env.AI,
        systemInstruction,
        history,
        message
      });
      if (aiReply) {
        reply = enforceReplyIntegrity(aiReply, quoteEstimate);
        mode = "workers-ai";
      }
    } catch {
      reply = "";
    }
  }

  if (!reply) {
    mode = "fallback";
    reply = buildFallbackReply({
      userMessage: message,
      qualificationState,
      quoteEstimate,
      mapContext,
      requestedPhotos,
      photoCount: photoCheck.photos.length
    });
  }

  const bookingPrefill = buildBookingPrefill(
    qualificationState,
    quoteEstimate,
    mapContext,
    requestedPhotos
  );

  const logPromise = logChatLeadToD1(env, {
    sessionId,
    qualificationState,
    quoteEstimate,
    mapContext,
    userMessage: message,
    mode
  });
  if (typeof context.waitUntil === "function") {
    context.waitUntil(logPromise);
  } else {
    await logPromise;
  }

  return jsonResponse(
    {
      sessionId,
      reply,
      qualificationState,
      quoteEstimate,
      mapContext,
      requestedPhotos,
      bookingPrefill,
      mode,
      disclaimer: DISCLAIMER
    },
    200
  );
}

export async function onRequest(context) {
  if (context.request.method === "POST") {
    return onRequestPost(context);
  }
  return jsonResponse({ ok: false, error: "Method not allowed." }, 405, {
    Allow: "POST"
  });
}
