// GET /api/streetview?address=... — Same-origin server-side Street View proxy
// Never exposes GOOGLE_MAPS_API_KEY to clients.
import { enforceSameOrigin, jsonResponse } from "../lib/pricing.js";

export async function onRequestGet({ request, env = {} }) {
  const originRejection = enforceSameOrigin(request);
  if (originRejection) return originRejection;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return jsonResponse({ ok: false, error: "Invalid request URL." }, 400);
  }

  const address = (url.searchParams.get("address") || "").trim();
  if (!address || address.length < 4 || address.length > 200) {
    return jsonResponse(
      { ok: false, error: "A valid address query parameter (4-200 characters) is required." },
      400
    );
  }

  const apiKey = env?.GOOGLE_MAPS_API_KEY ? String(env.GOOGLE_MAPS_API_KEY).trim() : "";
  if (!apiKey) {
    return jsonResponse(
      { ok: false, error: "Street View imagery proxy is not configured." },
      404
    );
  }

  try {
    const metaUrl = new URL("https://maps.googleapis.com/maps/api/streetview/metadata");
    metaUrl.searchParams.set("location", address);
    metaUrl.searchParams.set("source", "outdoor");
    metaUrl.searchParams.set("key", apiKey);

    const metaRes = await fetch(metaUrl.toString());
    if (!metaRes.ok) {
      return jsonResponse(
        { ok: false, error: "Street View metadata lookup unavailable." },
        502
      );
    }
    const metaData = await metaRes.json();
    if (!metaData || metaData.status !== "OK") {
      return jsonResponse(
        { ok: false, error: "No outdoor Street View imagery found for this address." },
        404
      );
    }

    const imgUrl = new URL("https://maps.googleapis.com/maps/api/streetview");
    imgUrl.searchParams.set("size", "640x400");
    imgUrl.searchParams.set("location", address);
    imgUrl.searchParams.set("source", "outdoor");
    imgUrl.searchParams.set("return_error_code", "true");
    imgUrl.searchParams.set("key", apiKey);

    const imgRes = await fetch(imgUrl.toString());
    if (!imgRes.ok) {
      return jsonResponse(
        { ok: false, error: "Street View image could not be retrieved." },
        404
      );
    }

    const contentType = imgRes.headers.get("Content-Type") || "image/jpeg";
    return new Response(imgRes.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
        "X-Robots-Tag": "noindex"
      }
    });
  } catch {
    return jsonResponse(
      { ok: false, error: "Street View lookup failed." },
      502
    );
  }
}

export async function onRequest(context) {
  if (context.request.method === "GET") {
    return onRequestGet(context);
  }
  return jsonResponse({ ok: false, error: "Method not allowed." }, 405, {
    Allow: "GET"
  });
}
