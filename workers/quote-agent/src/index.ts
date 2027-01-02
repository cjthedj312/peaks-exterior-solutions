import { Agent, callable, routeAgentRequest } from "agents";
import {
  CONTACT_EMAIL,
  CONTACT_PHONE,
  DISCLAIMER,
  SERVICE_CATALOG,
  buildGoogleMapsUrl,
  buildQuoteEstimate,
  classifyTerritory,
  extractQualification,
  generateUuid,
  getRequestedPhotos,
  jsonResponse,
  validatePhotos
} from "../../../functions/lib/pricing.js";

export interface Env {
  QUOTE_AGENT: DurableObjectNamespace<QuoteAgent>;
  AI?: {
    run: (
      model: string,
      input: { messages: Array<{ role: string; content: string }>; max_tokens?: number }
    ) => Promise<{
      response?: string;
      result?: { response?: string };
      choices?: Array<{ message?: { content?: string } }>;
    }>;
  };
  GEMINI_API_KEY?: string;
  GOOGLE_MAPS_API_KEY?: string;
}

export interface QualificationState {
  leadName: string | null;
  address: string | null;
  inServiceArea: boolean | null;
  service: string | null;
  details: {
    drivewaySize: string | null;
    snowDepth: string | null;
    slope: string | null;
    bins: number | null;
    lotSize: string | null;
  };
  missingFields: string[];
  stage: "greeting" | "qualifying" | "photo_request" | "quoted" | "ready_to_book";
}

export interface QuoteEstimate {
  serviceLabel: string;
  startingAt: number;
  rangeLabel: string;
  addOns: string[];
  notes: string;
}

export interface MapContext {
  lookupStatus: "google_maps" | "area_fallback" | "unprovided";
  formattedAddress: string | null;
  neighborhood: string | null;
  inTargetTerritory: boolean;
  serviceZone: "residential_core" | "commercial_or_extended" | null;
  googleMapsUrl: string | null;
  streetViewAvailable: boolean;
  streetViewProxyPath: string | null;
}

export interface QuoteState {
  sessionId: string;
  qualificationState: QualificationState;
  quoteEstimate: QuoteEstimate;
  mapContext: MapContext;
  requestedPhotos: string[];
  turnCount: number;
  updatedAt: string;
}

export interface ChatTurnInput {
  sessionId?: string;
  message: string;
  history?: Array<{ role: string; content: string }>;
  priorState?: QualificationState | null;
  context?: {
    leadName?: string;
    name?: string;
    address?: string;
    service?: string;
    drivewaySize?: string;
    snowDepth?: string;
    slope?: string;
    bins?: number;
    lotSize?: string;
    photos?: Array<{
      name?: string;
      mimeType?: string;
      sizeBytes?: number | null;
      dataUrl?: string | null;
    }>;
  };
}

export interface ChatTurnResponse {
  sessionId: string;
  reply: string;
  qualificationState: QualificationState;
  quoteEstimate: QuoteEstimate;
  mapContext: MapContext;
  requestedPhotos: string[];
  bookingPrefill: {
    name: string;
    address: string;
    service: string;
    quote: string;
    notes: string;
    requestedPhotos: string[];
  };
  mode: "gemini" | "workers-ai" | "fallback";
  disclaimer: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export class QuoteAgent extends Agent<Env, QuoteState> {
  initialState: QuoteState = {
    sessionId: "",
    qualificationState: {
      leadName: null,
      address: null,
      inServiceArea: null,
      service: null,
      details: {
        drivewaySize: null,
        snowDepth: null,
        slope: null,
        bins: null,
        lotSize: null
      },
      missingFields: ["address", "service"],
      stage: "greeting"
    },
    quoteEstimate: buildQuoteEstimate(null),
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
    requestedPhotos: getRequestedPhotos(null),
    turnCount: 0,
    updatedAt: new Date(0).toISOString()
  };

  async onStart(): Promise<void> {
    this.sql`
      CREATE TABLE IF NOT EXISTS quote_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        mode TEXT
      )
    `;
  }

  @callable()
  getQuoteState(): QuoteState {
    return this.state;
  }

  @callable()
  async chatTurn(input: ChatTurnInput): Promise<ChatTurnResponse> {
    const message = typeof input?.message === "string" ? input.message.trim() : "";
    if (!message || message.length > 2000) {
      throw new Error("A message between 1 and 2000 characters is required.");
    }

    const sessionId =
      typeof input?.sessionId === "string" && input.sessionId.trim()
        ? input.sessionId.trim().slice(0, 120)
        : this.state.sessionId || generateUuid();

    const ctx = input?.context && typeof input.context === "object" ? input.context : {};
    const photoCheck = validatePhotos(ctx.photos);
    if (!photoCheck.ok) {
      throw new Error(photoCheck.error || "Invalid photo attachments.");
    }

    const priorState =
      input?.priorState && typeof input.priorState === "object"
        ? input.priorState
        : this.state.turnCount > 0
          ? this.state.qualificationState
          : null;

    const qualificationState = extractQualification(
      message,
      priorState,
      { ...ctx, photos: photoCheck.photos }
    ) as QualificationState;

    const quoteEstimate = buildQuoteEstimate(qualificationState) as QuoteEstimate;
    const requestedPhotos = getRequestedPhotos(qualificationState.service) as string[];

    const mapsApiKey = this.env.GOOGLE_MAPS_API_KEY
      ? String(this.env.GOOGLE_MAPS_API_KEY).trim()
      : "";
    const { mapContext, streetViewInline } = await this.lookupMaps(
      qualificationState.address,
      mapsApiKey
    );

    if (qualificationState.address) {
      qualificationState.inServiceArea = mapContext.inTargetTerritory;
    }

    const systemInstruction = [
      "You are the Peaks Exterior Solutions Quote Assistant for Colorado Springs, CO (Wolf Ranch, Powers Corridor, Research Pkwy, Briargate, Cordera; core residential ZIPs 80924, 80920, 80921, 80927, 80908).",
      "Quick, clean & easy — fast, reliable exterior care using concrete-safe calcium/magnesium chloride ice melt and plain-water stormwater-friendly pressure washing. We handle residential properties, exterior care products (5-gal ice-melt buckets, perimeter salt strips, oil-stain concrete treatments), and Commercial / HOA / extended-area custom quotes (HOAs, storefronts, parking lots, larger properties). Payments: Cash, Check, Venmo, or Zelle.",
      'Every service, product, add-on, or plan price MUST include "Starting at".',
      `Always include verbatim: "${DISCLAIMER}"`,
      `Never invent street addresses, reviews, or testimonials. Direct customers to /booking.html, call/text ${CONTACT_PHONE}, or email ${CONTACT_EMAIL}. If mapContext.inTargetTerritory is false OR the user asks about commercial/HOA/parking lot/business/large properties, frame it clearly as outside our standard residential circle (Wolf Ranch, Powers Corridor & Research Pkwy in Colorado Springs) and eligible for an Extended / Commercial Custom Quote.`,
      `Catalog: Snow (${SERVICE_CATALOG.core.snow.rangeLabel}); Wash (${SERVICE_CATALOG.core.wash.rangeLabel}); Bins (${SERVICE_CATALOG.core.bins.rangeLabel}); Lawn (${SERVICE_CATALOG.core.lawn.rangeLabel}); Cleanup (${SERVICE_CATALOG.core.cleanup.rangeLabel}); Bundle (${SERVICE_CATALOG.plans.bundle.rangeLabel}); Products (5-gal bucket ${SERVICE_CATALOG.products.ice_melt_bucket.rangeLabel}; salt strips ${SERVICE_CATALOG.products.salt_strip.rangeLabel}; oil treatments ${SERVICE_CATALOG.products.oil_treatment.rangeLabel}); Commercial / HOA (${SERVICE_CATALOG.commercial.rangeLabel}).`,
      `Qualification: ${JSON.stringify(qualificationState)}`,
      `Estimate: ${JSON.stringify(quoteEstimate)}`,
      `Map context: ${JSON.stringify(mapContext)}`,
      `Requested photos: ${JSON.stringify(requestedPhotos)}`
    ].join("\n");

    const history = Array.isArray(input?.history) ? input.history : [];
    let mode: "gemini" | "workers-ai" | "fallback" = "fallback";
    let reply = "";

    const geminiKey = this.env.GEMINI_API_KEY
      ? String(this.env.GEMINI_API_KEY).trim()
      : "";
    if (geminiKey) {
      try {
        const geminiText = await this.callGemini(
          geminiKey,
          systemInstruction,
          history,
          message,
          photoCheck.photos,
          streetViewInline
        );
        if (geminiText) {
          reply = this.enforceDisclaimer(geminiText, quoteEstimate);
          mode = "gemini";
        }
      } catch {
        reply = "";
      }
    }

    if (!reply && this.env.AI && typeof this.env.AI.run === "function") {
      try {
        const messages = [{ role: "system", content: systemInstruction }];
        for (const turn of history.slice(-8)) {
          if (turn?.content) {
            messages.push({
              role: turn.role === "assistant" ? "assistant" : "user",
              content: String(turn.content).slice(0, 1500)
            });
          }
        }
        messages.push({ role: "user", content: message });

        const res = await this.env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
          messages,
          max_tokens: 420
        });
        const aiText = (
          res?.response ||
          res?.result?.response ||
          res?.choices?.[0]?.message?.content ||
          ""
        ).trim();
        if (aiText) {
          reply = this.enforceDisclaimer(aiText, quoteEstimate);
          mode = "workers-ai";
        }
      } catch {
        reply = "";
      }
    }

    if (!reply) {
      mode = "fallback";
      reply = this.buildFallbackReply(
        message,
        qualificationState,
        quoteEstimate,
        mapContext,
        requestedPhotos,
        photoCheck.photos.length
      );
    }

    const now = new Date().toISOString();
    this.sql`INSERT INTO quote_messages (created_at, role, content, mode) VALUES (${now}, 'user', ${message}, ${mode})`;
    this.sql`INSERT INTO quote_messages (created_at, role, content, mode) VALUES (${now}, 'assistant', ${reply}, ${mode})`;

    this.setState({
      sessionId,
      qualificationState,
      quoteEstimate,
      mapContext,
      requestedPhotos,
      turnCount: (this.state.turnCount || 0) + 1,
      updatedAt: now
    });

    const details = qualificationState.details;
    const noteParts = [
      mapContext.neighborhood ? `Area: ${mapContext.neighborhood}` : "",
      details.drivewaySize ? `Driveway: ${details.drivewaySize}` : "",
      details.snowDepth ? `Snow depth: ${details.snowDepth}` : "",
      details.slope ? `Slope: ${details.slope}` : "",
      details.bins !== null ? `Bins: ${details.bins}` : "",
      details.lotSize ? `Lot: ${details.lotSize}` : ""
    ].filter(Boolean);

    return {
      sessionId,
      reply,
      qualificationState,
      quoteEstimate,
      mapContext,
      requestedPhotos,
      bookingPrefill: {
        name: qualificationState.leadName || "",
        address: mapContext.formattedAddress || qualificationState.address || "",
        service: quoteEstimate.serviceLabel,
        quote: quoteEstimate.rangeLabel,
        notes: noteParts.join(" | "),
        requestedPhotos
      },
      mode,
      disclaimer: DISCLAIMER
    };
  }

  async onRequest(request: Request): Promise<Response> {
    if (request.method === "GET") {
      return jsonResponse(this.getQuoteState(), 200);
    }

    if (request.method !== "POST") {
      return jsonResponse({ ok: false, error: "Method not allowed." }, 405, {
        Allow: "GET, POST"
      });
    }

    let body: ChatTurnInput;
    try {
      body = (await request.json()) as ChatTurnInput;
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON payload." }, 400);
    }

    try {
      const result = await this.chatTurn(body);
      return jsonResponse(result, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to process chat turn.";
      console.error(JSON.stringify({ message: "quote-agent error", error: message }));
      return jsonResponse({ ok: false, error: message }, 400);
    }
  }

  private enforceDisclaimer(text: string, quoteEstimate: QuoteEstimate): string {
    let out = text.trim();
    if (!out.includes("Starting at") && out.includes("$")) {
      out = `${quoteEstimate.serviceLabel}: ${quoteEstimate.rangeLabel}.\n\n${out}`;
    }
    if (!out.includes(DISCLAIMER)) {
      out = `${out}\n\n${DISCLAIMER}`;
    }
    return out;
  }

  private isDirectContactQuestion(message: string): boolean {
    return /\b(phone|number|call|text|email|reach|contact|talk to)\b/i.test(message);
  }

  private buildTerritoryDisclosure(address: string | null, mapContext: MapContext): string {
    const displayAddr = mapContext.formattedAddress || address;
    if (!displayAddr) return "";
    if (mapContext.inTargetTerritory) {
      return `Great news—${mapContext.neighborhood || displayAddr} is right inside our standard Wolf Ranch / Powers & Research residential service zone.`;
    }
    return `Note: ${displayAddr} is outside our standard residential circle (Wolf Ranch, Powers Corridor & Research Pkwy in Colorado Springs — 80924/80920/80921/80927/80908), so it's eligible for an Extended / Commercial Custom Quote. Call/text ${CONTACT_PHONE} or email ${CONTACT_EMAIL} for a quick, easy custom estimate.`;
  }

  private buildFallbackReply(
    userMessage: string,
    qualificationState: QualificationState,
    quoteEstimate: QuoteEstimate,
    mapContext: MapContext,
    requestedPhotos: string[],
    photoCount: number
  ): string {
    const prefix = qualificationState.leadName ? `Hi ${qualificationState.leadName}! ` : "";
    const wantsContact = this.isDirectContactQuestion(userMessage);
    const contactLine = `You can reach Peaks Exterior Solutions directly by call/text at ${CONTACT_PHONE} or email at ${CONTACT_EMAIL}, or book online at /booking.html.`;
    const hasAddress = Boolean(qualificationState.address);
    const outOfArea = hasAddress && !mapContext.inTargetTerritory;
    const parts: string[] = [];

    if (qualificationState.stage === "greeting") {
      parts.push(
        wantsContact
          ? `${prefix}${contactLine}`
          : `${prefix}Welcome to Peaks Exterior Solutions! We provide quick, clean & easy exterior care across Wolf Ranch, Powers Corridor, Research Pkwy, Briargate, and Colorado Springs (80924), plus Commercial / HOA & Extended-Area custom quotes.`
      );
      parts.push(
        `Which option can we estimate today (Snow Starting at $35, Driveway Wash Starting at $99, Trash Bins Starting at $29, Lawn Starting at $39, Cleanup Starting at $119, 5-Gal Ice-Melt Bucket Starting at $25 new / Starting at $18 refill, All-Season Bundle Starting at $179/mo, or Commercial / HOA custom quote), and what is your address?`
      );
    } else if (qualificationState.stage === "qualifying") {
      if (wantsContact) parts.push(`${prefix}${contactLine}`);
      if (hasAddress) {
        parts.push(`${wantsContact ? "" : prefix}${this.buildTerritoryDisclosure(qualificationState.address, mapContext)}`);
        parts.push("Which service do you need estimated?");
      } else {
        parts.push(`${wantsContact ? "" : prefix}Got it—${quoteEstimate.serviceLabel} (${quoteEstimate.rangeLabel}). What is your street address or neighborhood?`);
      }
    } else if (qualificationState.stage === "photo_request") {
      if (wantsContact) parts.push(`${prefix}${contactLine}`);
      parts.push(
        `${wantsContact ? "" : prefix}${this.buildTerritoryDisclosure(qualificationState.address, mapContext)} For ${quoteEstimate.serviceLabel}, pricing is ${quoteEstimate.rangeLabel}.`
      );
      if (!outOfArea && qualificationState.service !== "commercial") {
        parts.push(`Please share quick area details or up to 3 photos: (1) ${requestedPhotos[0]}; (2) ${requestedPhotos[1]}.`);
      } else {
        parts.push(`For a fast Extended / Commercial custom quote, share 2–3 site photos here or reach us at ${CONTACT_PHONE} / ${CONTACT_EMAIL}.`);
      }
    } else if (qualificationState.stage === "ready_to_book") {
      if (outOfArea) parts.push(`${prefix}${this.buildTerritoryDisclosure(qualificationState.address, mapContext)}`);
      parts.push(
        `${outOfArea ? "" : prefix}Your ${quoteEstimate.serviceLabel} estimate (${quoteEstimate.rangeLabel}) for ${mapContext.formattedAddress || qualificationState.address} is ready to book.`
      );
      parts.push(
        photoCount > 0
          ? `We included your ${photoCount} area photo(s). Click "Continue to Booking" to prefill /booking.html or call/text ${CONTACT_PHONE} (${CONTACT_EMAIL}).`
          : `Click "Continue to Booking" to prefill /booking.html, attach optional area photos, or call/text ${CONTACT_PHONE} (${CONTACT_EMAIL}).`
      );
    } else {
      if (wantsContact) parts.push(`${prefix}${contactLine}`);
      if (outOfArea) parts.push(`${wantsContact ? "" : prefix}${this.buildTerritoryDisclosure(qualificationState.address, mapContext)}`);
      parts.push(
        `${wantsContact || outOfArea ? "" : prefix}Here is your ${quoteEstimate.serviceLabel} estimate for ${mapContext.formattedAddress || qualificationState.address}: ${quoteEstimate.rangeLabel}.`
      );
      if (!wantsContact) {
        parts.push(
          photoCount > 0
            ? `Thanks for sharing ${photoCount} area photo(s) for our crew to review.`
            : `Upload area photos (${requestedPhotos[0]}) or say "ready to book" to prefill /booking.html.`
        );
      }
    }

    parts.push(DISCLAIMER);
    return parts.filter(Boolean).join("\n\n");
  }

  private async lookupMaps(
    address: string | null,
    apiKey: string
  ): Promise<{
    mapContext: MapContext;
    streetViewInline: { mimeType: string; data: string } | null;
  }> {
    const territory = classifyTerritory(address || "");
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
      const query = hasRegionHint ? address : `${address}, Colorado Springs, CO`;
      const geoUrl = new URL("https://maps.googleapis.com/maps/api/geocode/json");
      geoUrl.searchParams.set("address", query);
      geoUrl.searchParams.set("key", apiKey);

      let formattedAddress = address;
      const geoRes = await fetch(geoUrl.toString());
      if (geoRes.ok) {
        const geoData = (await geoRes.json()) as {
          results?: Array<{ formatted_address?: string }>;
        };
        if (geoData.results?.[0]?.formatted_address) {
          formattedAddress = geoData.results[0].formatted_address;
        }
      }

      const updatedTerritory = classifyTerritory(`${address} ${formattedAddress}`);
      const metaUrl = new URL("https://maps.googleapis.com/maps/api/streetview/metadata");
      metaUrl.searchParams.set("location", formattedAddress);
      metaUrl.searchParams.set("source", "outdoor");
      metaUrl.searchParams.set("key", apiKey);

      let streetViewAvailable = false;
      let streetViewInline: { mimeType: string; data: string } | null = null;
      const metaRes = await fetch(metaUrl.toString());
      if (metaRes.ok) {
        const metaData = (await metaRes.json()) as { status?: string };
        if (metaData.status === "OK") {
          streetViewAvailable = true;
          try {
            const imgUrl = new URL("https://maps.googleapis.com/maps/api/streetview");
            imgUrl.searchParams.set("size", "640x400");
            imgUrl.searchParams.set("location", formattedAddress);
            imgUrl.searchParams.set("source", "outdoor");
            imgUrl.searchParams.set("return_error_code", "true");
            imgUrl.searchParams.set("key", apiKey);
            const imgRes = await fetch(imgUrl.toString());
            if (imgRes.ok) {
              const buf = await imgRes.arrayBuffer();
              const data = uint8ToBase64(new Uint8Array(buf));
              if (data) {
                streetViewInline = {
                  mimeType: imgRes.headers.get("Content-Type") || "image/jpeg",
                  data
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

  private async callGemini(
    apiKey: string,
    systemInstruction: string,
    history: Array<{ role: string; content: string }>,
    message: string,
    photos: Array<{ mimeType: string; base64Data: string | null }>,
    streetViewInline: { mimeType: string; data: string } | null
  ): Promise<string | null> {
    const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];
    for (const turn of history.slice(-8)) {
      if (turn?.content) {
        contents.push({
          role: turn.role === "assistant" ? "model" : "user",
          parts: [{ text: String(turn.content).slice(0, 1500) }]
        });
      }
    }

    const userParts: Array<Record<string, unknown>> = [{ text: message }];
    for (const p of photos) {
      if (p.base64Data && p.mimeType) {
        userParts.push({
          inlineData: { mimeType: p.mimeType, data: p.base64Data }
        });
      }
    }
    if (streetViewInline) {
      userParts.push({
        inlineData: { mimeType: streetViewInline.mimeType, data: streetViewInline.data }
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
        generationConfig: { temperature: 0.4, maxOutputTokens: 420 }
      })
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || "")
      .join("")
      .trim();
    return text || null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const agentResponse = await routeAgentRequest(request, env);
    if (agentResponse) return agentResponse;
    return jsonResponse(
      { ok: false, error: "Route not found. Use /agents/quote-agent/:sessionId" },
      404
    );
  }
} satisfies ExportedHandler<Env>;
