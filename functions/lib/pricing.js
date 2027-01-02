// Peaks Exterior Solutions — Shared Pricing, Territory, Qualification & Validation Engine
// Pure ES2022 + standard Fetch APIs (compatible with Cloudflare Pages Functions, Workers, and jsc).

export const DISCLAIMER =
  "Starting prices shown. Final quote may vary by size, slope, snow depth, or condition.";

export const CONTACT_EMAIL = "cj.the.dj3569@gmail.com";
export const CONTACT_PHONE = "(719) 619-8309";

export const ALLOWED_PHOTO_MIMES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTO_COUNT = 3;
export const MAX_PHOTO_DECODED_BYTES = 350 * 1024; // 350 KB
export const MAX_PHOTO_BASE64_CHARS = 480 * 1024; // 480 KB base64 bound

export const SERVICE_CATALOG = {
  core: {
    snow: {
      id: "snow",
      label: "Snow Shoveling + Concrete-Safe Ice Melt",
      startingAt: 35,
      introPrice: "Starting at $35",
      regularPrice: "Starting at $45",
      rangeLabel:
        'Starting at $35 intro / Starting at $45 regular (0–4", std 2-car); 5–8"+ Starting at $65–$85; sidewalks/steps/steep inclines Starting at +$15–$25; ice-melt add-on Starting at $15 intro (Starting at $20 reg. / Starting at $30 standalone)',
      notes:
        "Fast, reliable snow clearing with concrete-safe calcium/magnesium chloride ice melt."
    },
    wash: {
      id: "wash",
      label: "Driveway Pressure Washing",
      startingAt: 99,
      introPrice: "Starting at $99",
      regularPrice: "Starting at $125–$195",
      rangeLabel:
        "Starting at $99 intro / Starting at $125–$195 regular (plain water only, debris swept first, runoff kept off storm drains)",
      notes:
        "Plain-water stormwater-friendly pressure washing; debris swept first and runoff kept out of storm drains."
    },
    bins: {
      id: "bins",
      label: "Trash Bin Sanitizing (2 Bins)",
      startingAt: 29,
      introPrice: "Starting at $29",
      regularPrice: "Starting at $40",
      rangeLabel:
        "Starting at $29 intro / Starting at $40 regular (2 bins; Starting at +$10 extra bin)",
      notes: "Deodorizing & sanitizing exterior and interior rinse for 2 residential bins."
    },
    lawn: {
      id: "lawn",
      label: "Lawn Mowing & Edging",
      startingAt: 39,
      introPrice: "Starting at $39",
      regularPrice: "Starting at $45–$55 weekly / Starting at $60–$75 bi-weekly",
      rangeLabel:
        "Starting at $39 intro / Starting at $45–$55 weekly or Starting at $60–$75 bi-weekly (<= 1/4 acre)",
      notes:
        "Fast, clean, and reliable mowing, trimming, and walkway edging."
    },
    cleanup: {
      id: "cleanup",
      label: "Yard Debris & Overgrowth Cleanup",
      startingAt: 119,
      introPrice: "Starting at $119",
      regularPrice: "Starting at $45/hr",
      rangeLabel:
        "Starting at $119 intro or Starting at $45/hr (bagging included; small sod/turf removal custom quote Starting at $1.00–$1.50/sq ft, Starting at $250 min, 100–500 sq ft beds/strips)",
      notes: "Ground-level residential leaf, branch, and bed cleanup with bagging included."
    }
  },
  addOns: {
    oil_stain: {
      id: "oil_stain",
      label: "Oil-Stain Spot Treatment",
      priceLabel: "Starting at $25–$45"
    },
    patio_walkway: {
      id: "patio_walkway",
      label: "Back Patio / Side Walkway Wash",
      priceLabel: "Starting at $55–$95"
    },
    window_rinse: {
      id: "window_rinse",
      label: "Exterior Window-Screen Rinse (up to 10 ground-level)",
      priceLabel: "Starting at $25–$40"
    },
    gutter_clearing: {
      id: "gutter_clearing",
      label: "Single-Story Gutter & Downspout Clearing",
      priceLabel: "Starting at $85–$145"
    },
    ice_melt_bucket: {
      id: "ice_melt_bucket",
      label: "Winter Ice-Melt 5-Gal Porch Bucket",
      priceLabel: "Starting at $25 new (Starting at $18 refill)"
    },
    salt_strip: {
      id: "salt_strip",
      label: "Concrete-Safe Perimeter Salt Strip",
      priceLabel: "Starting at $15–$20"
    }
  },
  plans: {
    snow_pass: {
      id: "snow_pass",
      label: "Priority Snow Pass (Dec–Mar)",
      startingAt: 99,
      rangeLabel:
        'Starting at $99–$129/mo (12-hr priority clear on 2"+ storms, up to 3 pushes/mo; extra pushes Starting at $35/extra push + stoop melt)',
      notes: "Dec–Mar winter priority snow coverage with stoop melt."
    },
    bin_club: {
      id: "bin_club",
      label: "Bin Wash Club (All Year)",
      startingAt: 25,
      rangeLabel:
        "Starting at $25/mo monthly or Starting at $45/mo bi-weekly (2 bins, Starting at +$10 extra bin)",
      notes: "Year-round scheduled trash and recycling bin sanitizing."
    },
    lawn_plan: {
      id: "lawn_plan",
      label: "Lawn Mowing Plan (Apr–Oct)",
      startingAt: 119,
      rangeLabel:
        "Starting at $119–$139/mo bi-weekly or Starting at $169–$199/mo weekly (Apr–Oct, <= 1/4 acre)",
      notes: "Fast, reliable mowing and edging on a recurring Apr–Oct schedule."
    },
    deep_clean: {
      id: "deep_clean",
      label: "Bi-Annual Deep Clean (Spring & Fall)",
      startingAt: 249,
      rangeLabel: "Starting at $249/visit (Starting at $498/yr)",
      notes: "Seasonal Spring & Fall exterior refresh."
    },
    bundle: {
      id: "bundle",
      label: "Flagship All-Season Peaks Bundle",
      startingAt: 179,
      rangeLabel:
        "Starting at $179/mo (12-mo autopay: Priority Snow Pass + Bi-Weekly Lawn Mowing + Monthly Bin Wash + 10% off add-ons & Bi-Annual Deep Clean)",
      notes: "All-season residential exterior plan with priority scheduling."
    }
  },
  products: {
    ice_melt_bucket: {
      id: "ice_melt_bucket",
      label: "5-Gal Concrete-Safe Ice-Melt Bucket",
      startingAt: 25,
      rangeLabel: "Starting at $25 new / Starting at $18 refill",
      notes:
        "Concrete-safe calcium/magnesium chloride ice melt in a durable 5-gallon porch bucket for fast, easy winter access."
    },
    salt_strip: {
      id: "salt_strip",
      label: "Perimeter Salt Strips",
      startingAt: 15,
      rangeLabel: "Starting at $15–$20",
      notes:
        "Targeted concrete-safe salt strip along garage aprons, stoops, and high-traffic edges."
    },
    oil_treatment: {
      id: "oil_treatment",
      label: "Oil-Stain Concrete Treatments",
      startingAt: 25,
      rangeLabel: "Starting at $25–$45",
      notes:
        "Spot-applied concrete oil-stain treatment to lift buildup and freshen driveway surfaces."
    }
  },
  commercial: {
    id: "commercial",
    label: "Commercial / HOA & Extended-Area Custom Quote",
    startingAt: 0,
    rangeLabel: `Starting at custom quote (HOAs, storefronts, parking lots & larger properties — call/text ${CONTACT_PHONE} or email ${CONTACT_EMAIL})`,
    notes:
      "Quick, clean & easy custom quoting for HOAs, storefronts, parking lots, and larger properties — including sites outside our standard residential circle."
  },
  referral: {
    id: "neighbor_referral",
    label: "Neighbor Referral Credit",
    summary: "$15 off for both neighbors on their next scheduled service visit"
  }
};

const TARGET_ZIPS = {
  "80924": { neighborhood: "Wolf Ranch / Research Pkwy", confidence: "high" },
  "80920": { neighborhood: "Briargate / Powers Corridor", confidence: "high" },
  "80921": { neighborhood: "Northgate / Briargate", confidence: "high" },
  "80927": { neighborhood: "Powers Corridor East", confidence: "high" },
  "80908": { neighborhood: "North Powers / Black Forest Edge", confidence: "medium" }
};

const OUT_OF_AREA_CITIES = [
  "denver",
  "pueblo",
  "boulder",
  "aurora",
  "fort collins",
  "lakewood",
  "littleton",
  "fountain",
  "monument",
  "woodland park",
  "castle rock"
];

/**
 * Classify whether an address falls in Peaks Exterior Solutions' Colorado Springs target territory.
 */
export function classifyTerritory(address) {
  const raw = typeof address === "string" ? address.trim() : "";
  if (!raw) {
    return {
      inTargetTerritory: false,
      neighborhood: null,
      zip: null,
      confidence: "none"
    };
  }

  const lower = raw.toLowerCase();
  const zipMatch = raw.match(/\b(80\d{3})\b/);
  const zip = zipMatch ? zipMatch[1] : null;

  if (zip && TARGET_ZIPS[zip]) {
    let neighborhood = TARGET_ZIPS[zip].neighborhood;
    if (lower.includes("wolf ranch")) neighborhood = "Wolf Ranch";
    else if (lower.includes("cordera")) neighborhood = "Cordera";
    else if (lower.includes("briargate")) neighborhood = "Briargate";
    else if (lower.includes("research")) neighborhood = "Research Pkwy";
    else if (lower.includes("powers")) neighborhood = "Powers Corridor";

    return {
      inTargetTerritory: true,
      neighborhood,
      zip,
      confidence: TARGET_ZIPS[zip].confidence
    };
  }

  // Non-target ZIP check in Colorado Springs metro or elsewhere
  if (zip && !TARGET_ZIPS[zip]) {
    const isCos =
      lower.includes("colorado springs") ||
      lower.includes("colo springs") ||
      lower.includes(", co");
    return {
      inTargetTerritory: false,
      neighborhood: isCos ? "Outside North Powers / Wolf Ranch Core" : "Outside Service Area",
      zip,
      confidence: "high"
    };
  }

  if (OUT_OF_AREA_CITIES.some((city) => lower.includes(city))) {
    return {
      inTargetTerritory: false,
      neighborhood: "Outside Colorado Springs Service Area",
      zip: null,
      confidence: "high"
    };
  }

  if (lower.includes("wolf ranch") || lower.includes("wolf lake")) {
    return {
      inTargetTerritory: true,
      neighborhood: "Wolf Ranch",
      zip: zip || "80924",
      confidence: "high"
    };
  }
  if (lower.includes("cordera")) {
    return {
      inTargetTerritory: true,
      neighborhood: "Cordera",
      zip: zip || "80924",
      confidence: "high"
    };
  }
  if (lower.includes("research")) {
    return {
      inTargetTerritory: true,
      neighborhood: "Research Pkwy",
      zip: zip || "80924",
      confidence: "high"
    };
  }
  if (lower.includes("powers")) {
    return {
      inTargetTerritory: true,
      neighborhood: "Powers Corridor",
      zip: zip || "80924",
      confidence: "high"
    };
  }
  if (lower.includes("briargate")) {
    return {
      inTargetTerritory: true,
      neighborhood: "Briargate",
      zip: zip || "80920",
      confidence: "high"
    };
  }
  if (lower.includes("colorado springs") || lower.includes("colo springs")) {
    return {
      inTargetTerritory: true,
      neighborhood: "Colorado Springs",
      zip: null,
      confidence: "medium"
    };
  }

  return {
    inTargetTerritory: false,
    neighborhood: null,
    zip: null,
    confidence: "low"
  };
}

/**
 * Normalize a freeform service string into a canonical catalog ID.
 */
export function normalizeServiceKey(input) {
  if (typeof input !== "string" || !input.trim()) return null;
  const s = input.toLowerCase().trim();

  if (
    s === "bundle" ||
    s.includes("all-season") ||
    s.includes("all season") ||
    s.includes("peaks bundle") ||
    s.includes("179")
  ) {
    return "bundle";
  }
  if (s === "snow_pass" || s.includes("snow pass") || s.includes("priority snow")) {
    return "snow_pass";
  }
  if (s === "bin_club" || s.includes("bin club") || s.includes("bin wash club")) {
    return "bin_club";
  }
  if (s === "lawn_plan" || s.includes("lawn plan") || s.includes("mowing plan")) {
    return "lawn_plan";
  }
  if (s === "deep_clean" || s.includes("deep clean") || s.includes("bi-annual")) {
    return "deep_clean";
  }
  if (
    s === "commercial" ||
    s === "hoa" ||
    /\b(commercial|hoa|storefront|parking lots?|business|property manager|office park|retail|apartment|complex|large propert(?:y|ies)|extended[- ]area|custom quote)\b/.test(
      s
    )
  ) {
    return "commercial";
  }
  if (
    s === "products" ||
    s === "product" ||
    /\b(bucket|5[\s-]*gal(?:lon)?|refill|salt strips?|perimeter salt|oil[\s-]*stain concrete treatments?|oil treatments?|ice[\s-]*melt bucket|buy ice melt|products?|supplies)\b/.test(
      s
    )
  ) {
    return "products";
  }
  if (
    s === "snow" ||
    s.includes("snow") ||
    s.includes("shovel") ||
    s.includes("ice melt") ||
    s.includes("blizzard") ||
    s.includes("salt")
  ) {
    return "snow";
  }
  if (
    s === "wash" ||
    s.includes("pressure") ||
    s.includes("power wash") ||
    s.includes("driveway wash") ||
    s.includes("oil stain") ||
    s.includes("patio wash")
  ) {
    return "wash";
  }
  if (
    s === "bins" ||
    s.includes("bin") ||
    s.includes("trash") ||
    s.includes("garbage") ||
    s.includes("sanitiz")
  ) {
    return "bins";
  }
  if (
    s === "lawn" ||
    s.includes("lawn") ||
    s.includes("mow") ||
    s.includes("edg") ||
    s.includes("grass")
  ) {
    return "lawn";
  }
  if (
    s === "cleanup" ||
    s.includes("cleanup") ||
    s.includes("clean up") ||
    s.includes("debris") ||
    s.includes("overgrowth") ||
    s.includes("leaf") ||
    s.includes("leaves") ||
    s.includes("gutter") ||
    s.includes("sod")
  ) {
    return "cleanup";
  }

  return null;
}

function extractAddressFromMessage(message) {
  if (typeof message !== "string") return null;
  const trimmed = message.trim();
  if (!trimmed) return null;

  // Match full street address with city/state/ZIP (e.g. "1600 Broadway, Denver, CO 80202" or "9420 Wolf Lake Dr, Colorado Springs, CO 80924")
  const fullStreetPattern =
    /\b(\d{1,6}\s+[A-Za-z0-9.\s]{2,45}?(?:\b(?:st|street|ave|avenue|dr|drive|rd|road|ln|lane|way|ct|court|pl|place|cir|circle|blvd|boulevard|pkwy|parkway|trl|trail|loop|broadway)\b)?\s*,\s*[A-Za-z.\s]{2,30}(?:,\s*(?:CO|Colorado|[A-Z]{2}))?(?:[\s,]+\d{5})?)\b/i;
  const fullStreetMatch = trimmed.match(fullStreetPattern);
  if (fullStreetMatch) {
    return fullStreetMatch[1].replace(/[.;!?]+$/, "").trim();
  }

  // Match street address with standard suffix (with or without city/state/ZIP)
  const streetPattern =
    /\b(\d{1,6}\s+[A-Za-z0-9.\s]{2,40}?\b(?:st|street|ave|avenue|dr|drive|rd|road|ln|lane|way|ct|court|pl|place|cir|circle|blvd|boulevard|pkwy|parkway|trl|trail|loop|broadway)\b(?:\s*,?\s*(?:colorado springs|wolf ranch|cordera|briargate|denver|pueblo|boulder|aurora|monument|fountain|co|colorado|80\d{3})[\w\s,]*)*)/i;
  const streetMatch = trimmed.match(streetPattern);
  if (streetMatch) {
    return streetMatch[1].replace(/[.;!?]+$/, "").trim();
  }

  // Match local neighborhood or Colorado city + optional state/ZIP without rewriting city
  const areaPattern =
    /\b((?:wolf ranch|cordera|briargate|powers corridor|research pkwy|research parkway|colorado springs|denver|pueblo|boulder|aurora|fort collins|lakewood|littleton|fountain|monument|woodland park|castle rock)(?:[\s,]+(?:co|colorado))?(?:[\s,]+\d{5})?)\b/i;
  const areaMatch = trimmed.match(areaPattern);
  if (areaMatch) {
    return areaMatch[1].trim();
  }

  const zipMatch = trimmed.match(/\b(80\d{3})\b/);
  if (zipMatch) {
    const zip = zipMatch[1];
    if (TARGET_ZIPS[zip] || zip.startsWith("809")) {
      return `Colorado Springs, CO ${zip}`;
    }
    return `CO ${zip}`;
  }

  return null;
}

function extractNameFromMessage(message) {
  if (typeof message !== "string") return null;
  const m = message.match(
    /\b(?:[Mm]y name is|[Nn]ame's|[Tt]his is|I am|I'm|i am|i'm)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})?)\b/
  );
  if (!m) return null;
  const candidate = m[1].trim();
  const stopWords = new Set([
    "Wolf",
    "Colorado",
    "Looking",
    "Interested",
    "Near",
    "In",
    "From",
    "Ready",
    "Asking"
  ]);
  const firstWord = candidate.split(/\s+/)[0];
  if (stopWords.has(firstWord)) return null;
  return candidate;
}

function detectBookingIntent(message) {
  if (typeof message !== "string") return false;
  return /\b(book|schedule|reserve|sign me up|sign up|lock it in|let'?s do it|ready to book|confirm|go ahead|submit)\b/i.test(
    message
  );
}

/**
 * Update lead qualification state across multi-turn conversations.
 */
export function extractQualification(message, priorState = null, context = {}) {
  const prev = priorState && typeof priorState === "object" ? priorState : {};
  const ctx = context && typeof context === "object" ? context : {};
  const prevDetails =
    prev.details && typeof prev.details === "object" ? prev.details : {};

  const msg = typeof message === "string" ? message.trim() : "";
  const msgLower = msg.toLowerCase();

  const leadName =
    (typeof ctx.leadName === "string" && ctx.leadName.trim()) ||
    (typeof ctx.name === "string" && ctx.name.trim()) ||
    extractNameFromMessage(msg) ||
    prev.leadName ||
    null;

  const address =
    (typeof ctx.address === "string" && ctx.address.trim()) ||
    extractAddressFromMessage(msg) ||
    prev.address ||
    null;

  const territory = address ? classifyTerritory(address) : null;
  const inServiceArea = territory
    ? territory.inTargetTerritory
    : typeof prev.inServiceArea === "boolean"
      ? prev.inServiceArea
      : null;

  const service =
    normalizeServiceKey(ctx.service) ||
    normalizeServiceKey(msg) ||
    normalizeServiceKey(prev.service) ||
    null;

  // Details extraction
  let drivewaySize =
    (typeof ctx.drivewaySize === "string" && ctx.drivewaySize.trim()) ||
    prevDetails.drivewaySize ||
    null;
  if (!drivewaySize) {
    const carMatch = msgLower.match(/\b(1|2|3|4|single|double|triple)[\s-]*(car|stall|bay)\b/);
    if (carMatch) {
      drivewaySize = `${carMatch[1]}-car`;
    } else if (/\b(rv pad|oversized|long driveway|wide driveway)\b/i.test(msgLower)) {
      drivewaySize = "oversized";
    } else if (/\b(standard driveway)\b/i.test(msgLower)) {
      drivewaySize = "2-car";
    }
  }

  let snowDepth =
    (typeof ctx.snowDepth === "string" && ctx.snowDepth.trim()) ||
    prevDetails.snowDepth ||
    null;
  if (!snowDepth) {
    const depthMatch = msgLower.match(
      /\b(\d{1,2}(?:\s*-\s*\d{1,2})?)\s*(?:"|in\b|inch|inches)\b/
    );
    if (depthMatch) {
      snowDepth = `${depthMatch[1].replace(/\s+/g, "")}"`;
    } else if (/\b(light|dusting|flurry)\b/i.test(msgLower)) {
      snowDepth = '0-4"';
    } else if (/\b(heavy|deep|drift|blizzard)\b/i.test(msgLower)) {
      snowDepth = '5-8"+';
    }
  }

  let slope =
    (typeof ctx.slope === "string" && ctx.slope.trim()) ||
    prevDetails.slope ||
    null;
  if (!slope) {
    if (/\b(steep|incline|hill|sloped|grade)\b/i.test(msgLower)) {
      slope = "steep";
    } else if (/\b(flat|level|gentle)\b/i.test(msgLower)) {
      slope = "flat";
    }
  }

  let bins =
    typeof ctx.bins === "number" && Number.isFinite(ctx.bins) && ctx.bins > 0
      ? Math.round(ctx.bins)
      : typeof prevDetails.bins === "number"
        ? prevDetails.bins
        : null;
  if (bins === null) {
    const binMatch = msgLower.match(/\b(\d{1,2})\s*(?:trash\s+|recycling\s+|garbage\s+)?bins?\b/);
    if (binMatch) {
      bins = Math.min(10, Math.max(1, parseInt(binMatch[1], 10)));
    } else if (/\b(two|pair of)\s+bins?\b/i.test(msgLower)) {
      bins = 2;
    } else if (/\b(three)\s+bins?\b/i.test(msgLower)) {
      bins = 3;
    } else if (/\b(one|single)\s+bin\b/i.test(msgLower)) {
      bins = 1;
    }
  }

  let lotSize =
    (typeof ctx.lotSize === "string" && ctx.lotSize.trim()) ||
    prevDetails.lotSize ||
    null;
  if (!lotSize) {
    if (/\b(1\/4|quarter)\s*acre\b/i.test(msgLower)) {
      lotSize = "<= 1/4 acre";
    } else if (/\b(1\/3|1\/2|half)\s*acre\b/i.test(msgLower)) {
      lotSize = "> 1/4 acre";
    } else if (/\b(small yard|standard yard|standard lot|corner lot|townhome)\b/i.test(msgLower)) {
      lotSize = msgLower.match(/\b(small yard|standard yard|standard lot|corner lot|townhome)\b/i)[1];
    }
  }

  const details = { drivewaySize, snowDepth, slope, bins, lotSize };

  const missingFields = [];
  if (!address) missingFields.push("address");
  if (!service) missingFields.push("service");

  if (service === "snow" || service === "snow_pass") {
    if (!drivewaySize) missingFields.push("drivewaySize");
    if (service === "snow" && !snowDepth) missingFields.push("snowDepth");
  } else if (service === "wash" || service === "deep_clean") {
    if (!drivewaySize) missingFields.push("drivewaySize");
  } else if (service === "bins" || service === "bin_club") {
    if (bins === null) missingFields.push("bins");
  } else if (service === "lawn" || service === "lawn_plan" || service === "cleanup") {
    if (!lotSize) missingFields.push("lotSize");
  }

  const hasPhotos = Array.isArray(ctx.photos) && ctx.photos.length > 0;
  const hasServiceDetails = Boolean(
    drivewaySize || snowDepth || slope || bins !== null || lotSize
  );
  const bookingIntent = detectBookingIntent(msg);

  let stage = "greeting";
  if (!service && !address) {
    stage = "greeting";
  } else if (!service || !address) {
    stage = "qualifying";
  } else if (bookingIntent) {
    stage = "ready_to_book";
  } else if (hasPhotos || hasServiceDetails || prev.stage === "photo_request" || prev.stage === "quoted") {
    stage = "quoted";
  } else {
    stage = "photo_request";
  }

  return {
    leadName,
    address,
    inServiceArea,
    service,
    details,
    missingFields,
    stage
  };
}

/**
 * Build a verified "Starting at" quote estimate from qualification state.
 */
export function buildQuoteEstimate(qualificationState) {
  const state =
    qualificationState && typeof qualificationState === "object"
      ? qualificationState
      : {};
  const service = normalizeServiceKey(state.service);
  const details = state.details && typeof state.details === "object" ? state.details : {};

  if (service === "snow") {
    const depthStr = String(details.snowDepth || "").toLowerCase();
    const heavySnow =
      /[5-9]|1\d/.test(depthStr) ||
      depthStr.includes("heavy") ||
      depthStr.includes("deep");
    const steep = String(details.slope || "").toLowerCase() === "steep";
    const oversized =
      String(details.drivewaySize || "").includes("3") ||
      String(details.drivewaySize || "").includes("4") ||
      String(details.drivewaySize || "").includes("oversized");

    let startingAt = heavySnow ? 65 : 35;
    if (oversized && !heavySnow) startingAt = 45;

    const addOns = [
      "Concrete-Safe Ice-Melt Add-On: Starting at $15 intro (Starting at $20 regular / Starting at $30 standalone)",
      "Winter Ice-Melt 5-Gal Porch Bucket: Starting at $25 new (Starting at $18 refill)",
      "Priority Snow Pass (Dec–Mar): Starting at $99–$129/mo"
    ];
    if (steep) {
      addOns.unshift("Sidewalks/steps/steep inclines: Starting at +$15–$25");
    }

    return {
      serviceLabel: SERVICE_CATALOG.core.snow.label,
      startingAt,
      rangeLabel: heavySnow
        ? 'Starting at $65–$85 (5–8"+ snow clear)'
        : 'Starting at $35 intro / Starting at $45 regular (0–4", std 2-car driveway)',
      addOns,
      notes: SERVICE_CATALOG.core.snow.notes
    };
  }

  if (service === "wash") {
    return {
      serviceLabel: SERVICE_CATALOG.core.wash.label,
      startingAt: 99,
      rangeLabel:
        "Starting at $99 intro / Starting at $125–$195 regular (plain water only)",
      addOns: [
        "Oil-Stain Spot Treatment: Starting at $25–$45",
        "Back Patio / Side Walkway Wash: Starting at $55–$95",
        "Exterior Window-Screen Rinse (up to 10 ground-level): Starting at $25–$40"
      ],
      notes: SERVICE_CATALOG.core.wash.notes
    };
  }

  if (service === "bins") {
    const binCount = typeof details.bins === "number" ? details.bins : 2;
    const extraBins = Math.max(0, binCount - 2);
    const startingAt = 29 + extraBins * 10;
    const addOns = [
      "Extra Bin Add-On: Starting at +$10/bin",
      "Bin Wash Club (All Year): Starting at $25/mo monthly or Starting at $45/mo bi-weekly"
    ];
    return {
      serviceLabel: SERVICE_CATALOG.core.bins.label,
      startingAt,
      rangeLabel:
        extraBins > 0
          ? `Starting at $${startingAt} intro (${binCount} bins) / Starting at $${40 + extraBins * 10} regular`
          : "Starting at $29 intro / Starting at $40 regular (2 bins)",
      addOns,
      notes: SERVICE_CATALOG.core.bins.notes
    };
  }

  if (service === "lawn") {
    return {
      serviceLabel: SERVICE_CATALOG.core.lawn.label,
      startingAt: 39,
      rangeLabel:
        "Starting at $39 intro / Starting at $45–$55 weekly or Starting at $60–$75 bi-weekly (<= 1/4 acre)",
      addOns: [
        "Lawn Mowing Plan (Apr–Oct): Starting at $119–$139/mo bi-weekly or Starting at $169–$199/mo weekly",
        "Yard Debris & Overgrowth Cleanup: Starting at $119 intro or Starting at $45/hr"
      ],
      notes: SERVICE_CATALOG.core.lawn.notes
    };
  }

  if (service === "cleanup") {
    return {
      serviceLabel: SERVICE_CATALOG.core.cleanup.label,
      startingAt: 119,
      rangeLabel:
        "Starting at $119 intro or Starting at $45/hr (bagging included)",
      addOns: [
        "Single-Story Gutter & Downspout Clearing: Starting at $85–$145",
        "Small Sod/Turf Removal (100–500 sq ft): Starting at $1.00–$1.50/sq ft (Starting at $250 min)"
      ],
      notes: SERVICE_CATALOG.core.cleanup.notes
    };
  }

  if (service === "products") {
    return {
      serviceLabel: "Exterior Care Products (Ice Melt & Concrete Treatments)",
      startingAt: 15,
      rangeLabel:
        "Starting at $25 new / Starting at $18 refill (5-gal ice-melt bucket); Starting at $15–$20 (perimeter salt strips); Starting at $25–$45 (oil-stain concrete treatments)",
      addOns: [
        "5-Gal Concrete-Safe Ice-Melt Bucket: Starting at $25 new / Starting at $18 refill",
        "Perimeter Salt Strips: Starting at $15–$20",
        "Oil-Stain Concrete Treatments: Starting at $25–$45"
      ],
      notes:
        "Fast, reliable concrete-safe supplies for quick porch drop-off or local pickup."
    };
  }

  if (service === "commercial") {
    return {
      serviceLabel: SERVICE_CATALOG.commercial.label,
      startingAt: 0,
      rangeLabel: SERVICE_CATALOG.commercial.rangeLabel,
      addOns: [
        "HOA walkways & shared entries (Starting at custom quote)",
        "Storefront snow, ice & wash care (Starting at custom quote)",
        "Parking lots & larger properties (Starting at custom quote)"
      ],
      notes: SERVICE_CATALOG.commercial.notes
    };
  }

  if (service && SERVICE_CATALOG.plans[service]) {
    const plan = SERVICE_CATALOG.plans[service];
    return {
      serviceLabel: plan.label,
      startingAt: plan.startingAt,
      rangeLabel: plan.rangeLabel,
      addOns: [
        "Neighbor Referral Credit: $15 off for both neighbors on their next scheduled service visit"
      ],
      notes: plan.notes
    };
  }

  return {
    serviceLabel: "Peaks Exterior Care Estimate",
    startingAt: 29,
    rangeLabel:
      "Starting at $29 (2 bins), Starting at $35 (snow), Starting at $39 (lawn), Starting at $99 (driveway wash), Starting at $119 (cleanup), Starting at $25 new / Starting at $18 refill (5-gal ice-melt bucket), Starting at $179/mo (All-Season Bundle), or custom quote for Commercial / HOA",
    addOns: [
      "Priority Snow Pass (Dec–Mar): Starting at $99–$129/mo",
      "Bin Wash Club (All Year): Starting at $25/mo",
      "Commercial / HOA & Extended-Area Custom Quote: Starting at custom quote",
      "Neighbor Referral Credit: $15 off for both neighbors"
    ],
    notes:
      "Quick, clean & easy exterior care in Wolf Ranch, Powers & Research Pkwy — plus Commercial, HOA & extended-area custom quotes."
  };
}

/**
 * Return concrete, helpful area-photo requests tailored to the requested service.
 */
export function getRequestedPhotos(service) {
  const key = normalizeServiceKey(service);
  if (key === "snow" || key === "snow_pass") {
    return [
      "Full driveway view from the street showing length, width, and any slope/incline",
      "Front steps, porch stoop, and sidewalk edge",
      "Any snow drifts or shaded ice spots near the garage apron"
    ];
  }
  if (key === "wash" || key === "deep_clean") {
    return [
      "Wide shot of the full driveway and curb/drainage slope",
      "Close-up of any oil spots, tire marks, or heavy buildup",
      "Back patio or side walkway if you want an add-on wash estimate"
    ];
  }
  if (key === "bins" || key === "bin_club") {
    return [
      "Photo of all trash/recycling bins lined up so we can confirm bin count",
      "Quick view of the inside or lid if there is heavy stuck-on buildup"
    ];
  }
  if (key === "lawn" || key === "lawn_plan") {
    return [
      "Front and back yard views showing grass height and any slope",
      "Side-yard gate width and any tight edging along rock beds or fences"
    ];
  }
  if (key === "cleanup") {
    return [
      "Wide shot of overgrown beds, leaf buildup, or branches to clear",
      "Close-up of any sod/turf strip or single-story gutter section"
    ];
  }
  if (key === "commercial") {
    return [
      "Wide view of parking lot, storefront, or HOA common walkways",
      "Close-up of main entryways, ramps, or loading/access zones",
      "Any snow-push staging areas or heavy buildup zones"
    ];
  }
  if (key === "products") {
    return [
      "Front porch or garage stoop spot for 5-gal ice-melt bucket drop-off",
      "Close-up of any oil stains or apron edges if ordering concrete treatments"
    ];
  }
  return [
    "Wide front view of your driveway and walkway",
    "Front/back lawn and side-yard gate access",
    "Trash/recycling bins or any specific problem spots"
  ];
}

export function buildGoogleMapsUrl(address) {
  const clean = typeof address === "string" ? address.trim() : "";
  if (!clean) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

// ---------------------------------------------------------------------------
// Shared HTTP, Origin, Payload & Photo Validation Helpers (Pure ES2022)
// ---------------------------------------------------------------------------

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders
  });
  return new Response(JSON.stringify(data), { status, headers });
}

export function isAllowedOriginValue(rawOrigin, requestUrlStr) {
  if (!rawOrigin || typeof rawOrigin !== "string") return false;
  let parsed;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return false;
  }

  let reqOrigin = null;
  try {
    reqOrigin = new URL(requestUrlStr).origin;
  } catch {
    reqOrigin = null;
  }

  if (reqOrigin && parsed.origin === reqOrigin) return true;

  const host = parsed.hostname.toLowerCase();
  const proto = parsed.protocol.toLowerCase();

  if (proto === "https:" && (host === "peakssolutions.company" || host === "www.peakssolutions.company")) {
    return true;
  }
  if (proto === "https:" && host.endsWith(".pages.dev") && host.length > ".pages.dev".length) {
    return true;
  }
  if ((proto === "http:" || proto === "https:") && (host === "127.0.0.1" || host === "localhost")) {
    return true;
  }
  return false;
}

/**
 * Validate same-origin Origin / Referer headers to block cross-site abuse.
 * Returns null if allowed, or a 403 Response if rejected.
 */
export function enforceSameOrigin(request) {
  const secFetchSite = request.headers.get("Sec-Fetch-Site");
  if (secFetchSite && secFetchSite.toLowerCase() === "cross-site") {
    return jsonResponse(
      { ok: false, error: "Cross-site requests are not permitted." },
      403
    );
  }

  const origin = request.headers.get("Origin");
  if (origin) {
    if (!isAllowedOriginValue(origin, request.url)) {
      return jsonResponse(
        { ok: false, error: "Origin not permitted." },
        403
      );
    }
    return null;
  }

  const referer = request.headers.get("Referer");
  if (referer) {
    if (!isAllowedOriginValue(referer, request.url)) {
      return jsonResponse(
        { ok: false, error: "Referer origin not permitted." },
        403
      );
    }
  }

  return null;
}

export function utf8ByteLength(str) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str).length;
  }
  return str.length;
}

/**
 * Read and parse a bounded JSON request body.
 * Returns { ok: true, body } or { ok: false, response }.
 */
export async function readBoundedJson(request, maxBytes) {
  const contentLen = request.headers.get("Content-Length");
  if (contentLen) {
    const declared = Number(contentLen);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        response: jsonResponse(
          { ok: false, error: `Payload exceeds maximum size of ${maxBytes} bytes.` },
          413
        )
      };
    }
  }

  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: "Unable to read request body." }, 400)
    };
  }

  if (utf8ByteLength(rawText) > maxBytes) {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, error: `Payload exceeds maximum size of ${maxBytes} bytes.` },
        413
      )
    };
  }

  if (!rawText.trim()) {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: "JSON request body is required." }, 400)
    };
  }

  try {
    const body = JSON.parse(rawText);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return {
        ok: false,
        response: jsonResponse({ ok: false, error: "Request body must be a JSON object." }, 400)
      };
    }
    return { ok: true, body };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: "Invalid JSON payload." }, 400)
    };
  }
}

export function generateUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Standard UUIDv4 fallback if crypto.randomUUID is absent
  const hex = "0123456789abcdef";
  let out = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += "-";
    else if (i === 14) out += "4";
    else out += hex[Math.floor(Math.random() * 16)];
  }
  return out;
}

/**
 * Validate optional photo attachments (max 3, allowed MIME types, <= 350 KB decoded).
 * Returns { ok: true, photos } or { ok: false, error }.
 */
export function validatePhotos(rawPhotos) {
  if (rawPhotos === undefined || rawPhotos === null) {
    return { ok: true, photos: [] };
  }
  if (!Array.isArray(rawPhotos)) {
    return { ok: false, error: "Photos must be an array." };
  }
  if (rawPhotos.length > MAX_PHOTO_COUNT) {
    return {
      ok: false,
      error: `A maximum of ${MAX_PHOTO_COUNT} photos is allowed per submission.`
    };
  }

  const sanitized = [];
  for (let i = 0; i < rawPhotos.length; i++) {
    const item = rawPhotos[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Photo #${i + 1} is invalid.` };
    }

    const name =
      typeof item.name === "string" && item.name.trim()
        ? item.name.trim().slice(0, 120)
        : `area-photo-${i + 1}.jpg`;
    let mimeType =
      typeof item.mimeType === "string" ? item.mimeType.trim().toLowerCase() : "";
    const dataUrl = typeof item.dataUrl === "string" ? item.dataUrl.trim() : "";

    if (dataUrl) {
      const match = dataUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!match) {
        return {
          ok: false,
          error: `Photo "${name}" must be a valid base64 image data URL.`
        };
      }
      const dataUrlMime = match[1].toLowerCase();
      if (!mimeType) mimeType = dataUrlMime;
      if (mimeType !== dataUrlMime) {
        return {
          ok: false,
          error: `Photo "${name}" MIME type does not match its data URL.`
        };
      }
      if (!ALLOWED_PHOTO_MIMES.includes(mimeType)) {
        return {
          ok: false,
          error: `Photo "${name}" must be JPEG, PNG, or WebP.`
        };
      }

      const b64 = match[2].replace(/\s+/g, "");
      if (b64.length > MAX_PHOTO_BASE64_CHARS) {
        return {
          ok: false,
          error: `Photo "${name}" exceeds the 350 KB limit.`
        };
      }
      const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
      const decodedBytes = Math.floor((b64.length * 3) / 4) - padding;
      if (decodedBytes <= 0 || decodedBytes > MAX_PHOTO_DECODED_BYTES) {
        return {
          ok: false,
          error: `Photo "${name}" must be <= 350 KB.`
        };
      }

      sanitized.push({
        name,
        mimeType,
        sizeBytes: decodedBytes,
        base64Data: b64,
        dataUrl: `data:${mimeType};base64,${b64}`
      });
    } else {
      if (!ALLOWED_PHOTO_MIMES.includes(mimeType)) {
        return {
          ok: false,
          error: `Photo "${name}" must be JPEG, PNG, or WebP.`
        };
      }
      sanitized.push({
        name,
        mimeType,
        sizeBytes: typeof item.sizeBytes === "number" ? item.sizeBytes : null,
        base64Data: null,
        dataUrl: null
      });
    }
  }

  return { ok: true, photos: sanitized };
}
