// Peaks Exterior Solutions — Interactive Service Area Map (Leaflet + Layered SVG Fallback)
(() => {
  const CENTER = [38.9675, -104.7325]; // Wolf Ranch / Powers Corridor, Colorado Springs, CO
  const INNER_RADIUS_MI = 4.5;
  const OUTER_RADIUS_MI = 10;
  const MILES_TO_METERS = 1609.344;

  const mapContainer = document.getElementById("peaks-service-map");
  if (!mapContainer) return;

  const addressInput = document.getElementById("map-address-input");
  const checkBtn = document.getElementById("map-check-btn");
  const gmapsLink = document.getElementById("map-gmaps-link");
  const bookLink = document.getElementById("map-book-link");
  const chatBtn = document.getElementById("map-chat-btn");
  const statusEl = document.getElementById("map-zone-status");
  const zoneButtons = Array.from(document.querySelectorAll("[data-map-zone]"));

  let leafletMap = null;
  let innerCircle = null;
  let outerCircle = null;
  let activeZone = "all";

  const STANDARD_ZIPS = ["80924", "80920", "80921"];
  const EXTENDED_ZIPS = ["80927", "80908", "80918", "80922", "80923", "80919"];

  function buildGoogleMapsUrl(rawAddress) {
    const cleaned = (rawAddress || "").trim();
    const query = cleaned
      ? `${cleaned}${/colorado springs|\bco\b|809\d{2}/i.test(cleaned) ? "" : ", Colorado Springs, CO"}`
      : "Wolf Ranch, Colorado Springs, CO 80924";
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  function updateLinks(rawAddress) {
    const cleaned = (rawAddress || "").trim();
    if (gmapsLink) {
      gmapsLink.href = buildGoogleMapsUrl(cleaned);
    }
    if (bookLink) {
      const params = new URLSearchParams();
      if (cleaned) params.set("address", cleaned);
      if (activeZone === "commercial") {
        params.set("service", "Commercial / HOA Custom Quote");
        params.set("quote", "Custom Quote");
      }
      const qs = params.toString();
      bookLink.href = `/booking.html${qs ? `?${qs}` : ""}`;
    }
  }

  function updateZoneMessage(rawAddress) {
    if (!statusEl) return;
    const text = (rawAddress || "").trim();
    if (!text) {
      statusEl.innerHTML =
        activeZone === "commercial"
          ? "<strong>Outer 10-mi Extended &amp; Commercial / HOA Zone:</strong> Larger lots, storefronts, HOAs, and parking lots receive custom quotes."
          : "<strong>Inner 4.5-mi Standard Residential Zone:</strong> Flat <em>Starting at</em> pricing across Wolf Ranch, Cordera, Briargate, Pine Creek &amp; Powers Corridor.";
      return;
    }

    const zipMatch = text.match(/\b(809\d{2})\b/);
    const lower = text.toLowerCase();
    const isStandardName =
      /wolf ranch|cordera|briargate|pine creek|research|powers|gateway park|wolf lake|woodmen/.test(lower);
    const isCommercialHint = /hoa|commercial|store|office|plaza|parking|suite|apartments|condo|business/.test(lower);

    if (isCommercialHint) {
      statusEl.innerHTML =
        "<strong>Commercial / HOA Inquiry Detected:</strong> We serve commercial properties, storefronts &amp; HOAs across the 10-mi Colorado Springs zone. Request a custom quote below.";
    } else if (isStandardName || (zipMatch && STANDARD_ZIPS.includes(zipMatch[1]))) {
      statusEl.innerHTML =
        "<strong>Inside Standard Residential Zone (~4.5 mi):</strong> Eligible for upfront <em>Starting at</em> pricing and priority scheduling. Open Google Maps or book in 2 minutes.";
    } else if (zipMatch && EXTENDED_ZIPS.includes(zipMatch[1])) {
      statusEl.innerHTML =
        "<strong>Inside Extended &amp; Commercial / HOA Zone (~10 mi):</strong> Available for scheduled residential service and custom Commercial / HOA quotes.";
    } else {
      statusEl.innerHTML =
        "<strong>Ready to verify on Google Maps:</strong> Open the link below to confirm exact pin location around Wolf Ranch / Powers Corridor, or request a quote.";
    }
  }

  function applyZoneFocus(zone) {
    activeZone = zone;
    zoneButtons.forEach((btn) => {
      const pressed = btn.getAttribute("data-map-zone") === zone;
      btn.setAttribute("aria-pressed", pressed ? "true" : "false");
    });

    const svgInner = mapContainer.querySelector("[data-svg-inner]");
    const svgOuter = mapContainer.querySelector("[data-svg-outer]");
    if (svgInner && svgOuter) {
      if (zone === "residential") {
        svgInner.setAttribute("fill-opacity", "0.38");
        svgOuter.setAttribute("opacity", "0.45");
      } else if (zone === "commercial") {
        svgInner.setAttribute("fill-opacity", "0.14");
        svgOuter.setAttribute("opacity", "1");
        svgOuter.setAttribute("fill-opacity", "0.24");
      } else {
        svgInner.setAttribute("fill-opacity", "0.28");
        svgOuter.setAttribute("opacity", "1");
        svgOuter.setAttribute("fill-opacity", "0.12");
      }
    }

    if (leafletMap && innerCircle && outerCircle) {
      if (zone === "residential") {
        leafletMap.fitBounds(innerCircle.getBounds(), { padding: [18, 18] });
        innerCircle.setStyle({ fillOpacity: 0.34, weight: 3.5 });
        outerCircle.setStyle({ fillOpacity: 0.05, weight: 2 });
      } else if (zone === "commercial") {
        leafletMap.fitBounds(outerCircle.getBounds(), { padding: [16, 16] });
        innerCircle.setStyle({ fillOpacity: 0.14, weight: 2 });
        outerCircle.setStyle({ fillOpacity: 0.22, weight: 3.5 });
      } else {
        leafletMap.fitBounds(outerCircle.getBounds(), { padding: [16, 16] });
        innerCircle.setStyle({ fillOpacity: 0.26, weight: 3 });
        outerCircle.setStyle({ fillOpacity: 0.1, weight: 2.5 });
      }
    }

    updateLinks(addressInput ? addressInput.value : "");
    updateZoneMessage(addressInput ? addressInput.value : "");
  }

  function renderSvgFallback() {
    mapContainer.innerHTML = `
      <div class="map-svg-fallback" role="img" aria-label="Service area map centered on Wolf Ranch and Powers Corridor, Colorado Springs with a 4.5-mile forest green residential circle and a 10-mile navy dashed extended residential and Commercial HOA zone">
        <svg viewBox="0 0 680 400" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
          <defs>
            <pattern id="mapGrid" width="34" height="34" patternUnits="userSpaceOnUse">
              <path d="M 34 0 L 0 0 0 34" fill="none" stroke="rgba(15,42,74,0.08)" stroke-width="1"/>
            </pattern>
            <linearGradient id="frontRange" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#0F2A4A" stop-opacity="0.16"/>
              <stop offset="100%" stop-color="#0F2A4A" stop-opacity="0.02"/>
            </linearGradient>
          </defs>
          <rect width="680" height="400" fill="#E3EFE8"/>
          <rect width="680" height="400" fill="url(#mapGrid)"/>
          <path d="M0 0 L155 0 L110 120 L140 245 L95 400 L0 400 Z" fill="url(#frontRange)"/>
          <!-- Major Colorado Springs corridors (schematic) -->
          <path d="M185 0 L165 400" stroke="#9EB3C7" stroke-width="5" stroke-linecap="round"/>
          <path d="M405 0 L390 400" stroke="#89A4BC" stroke-width="6" stroke-linecap="round"/>
          <path d="M90 198 L640 198" stroke="#9EB3C7" stroke-width="4" stroke-linecap="round"/>
          <path d="M120 265 L640 250" stroke="#9EB3C7" stroke-width="4" stroke-linecap="round"/>
          <path d="M150 135 L620 120" stroke="#B3C6D6" stroke-width="3" stroke-linecap="round"/>
          <text x="192" y="26" fill="#3B536A" font-family="Inter, sans-serif" font-size="11" font-weight="700">I-25</text>
          <text x="412" y="26" fill="#3B536A" font-family="Inter, sans-serif" font-size="11" font-weight="700">Powers Blvd (SH 21)</text>
          <text x="535" y="191" fill="#3B536A" font-family="Inter, sans-serif" font-size="11" font-weight="700">Research Pkwy</text>
          <text x="535" y="270" fill="#3B536A" font-family="Inter, sans-serif" font-size="11" font-weight="700">Woodmen Rd</text>

          <!-- Outer 10-mi Extended & Commercial / HOA Ring -->
          <circle data-svg-outer cx="365" cy="198" r="168" fill="#0F2A4A" fill-opacity="0.12" stroke="#0F2A4A" stroke-width="3" stroke-dasharray="10 7"/>
          <rect x="253" y="42" width="224" height="24" rx="12" fill="#0F2A4A"/>
          <text x="365" y="58" text-anchor="middle" fill="#6FD49E" font-family="Montserrat, sans-serif" font-size="11" font-weight="800">10 MI • EXTENDED &amp; COMMERCIAL / HOA</text>

          <!-- Inner 4.5-mi Standard Residential Circle -->
          <circle data-svg-inner cx="365" cy="198" r="90" fill="#1E6B45" fill-opacity="0.28" stroke="#1E6B45" stroke-width="3.5"/>
          <rect x="285" y="122" width="160" height="20" rx="10" fill="#1E6B45"/>
          <text x="365" y="136" text-anchor="middle" fill="#FFFFFF" font-family="Montserrat, sans-serif" font-size="10" font-weight="800">4.5 MI • RESIDENTIAL</text>

          <!-- Neighborhood Markers -->
          <text x="315" y="172" fill="#0F2A4A" font-family="Inter, sans-serif" font-size="11" font-weight="700">Cordera</text>
          <text x="275" y="214" fill="#0F2A4A" font-family="Inter, sans-serif" font-size="11" font-weight="700">Briargate</text>
          <text x="288" y="246" fill="#0F2A4A" font-family="Inter, sans-serif" font-size="11" font-weight="700">Pine Creek</text>
          <text x="415" y="220" fill="#0F2A4A" font-family="Inter, sans-serif" font-size="11" font-weight="700">80924</text>
          <text x="470" y="106" fill="#0F2A4A" font-family="Inter, sans-serif" font-size="10" font-weight="700">Black Forest (80908)</text>
          <text x="466" y="302" fill="#0F2A4A" font-family="Inter, sans-serif" font-size="10" font-weight="700">80927 / Stetson Hills</text>

          <!-- Center Pin: Wolf Ranch / Powers Corridor -->
          <circle cx="365" cy="198" r="14" fill="#6FD49E" fill-opacity="0.65"/>
          <circle cx="365" cy="198" r="8" fill="#0F2A4A" stroke="#FFFFFF" stroke-width="2.5"/>
          <rect x="300" y="213" width="130" height="22" rx="5" fill="#FFFFFF" stroke="#0F2A4A" stroke-width="1.5"/>
          <text x="365" y="228" text-anchor="middle" fill="#0F2A4A" font-family="Montserrat, sans-serif" font-size="10.5" font-weight="800">Wolf Ranch Center</text>
        </svg>
      </div>
    `;
  }

  function initLeaflet() {
    if (!window.L || leafletMap) return;
    try {
      const mount = document.createElement("div");
      mount.style.width = "100%";
      mount.style.height = "100%";
      mapContainer.innerHTML = "";
      mapContainer.appendChild(mount);

      leafletMap = window.L.map(mount, {
        center: CENTER,
        zoom: 11,
        scrollWheelZoom: false
      });

      window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: "&copy; OpenStreetMap contributors"
      }).addTo(leafletMap);

      outerCircle = window.L.circle(CENTER, {
        radius: OUTER_RADIUS_MI * MILES_TO_METERS,
        color: "#0F2A4A",
        weight: 2.5,
        dashArray: "10 8",
        fillColor: "#0F2A4A",
        fillOpacity: 0.1
      })
        .addTo(leafletMap)
        .bindPopup(
          "<strong>Extended Residential &amp; Commercial / HOA Zone (~10 mi)</strong><br/>Larger lots, storefronts, HOAs &amp; parking lots. Custom quotes available."
        );

      innerCircle = window.L.circle(CENTER, {
        radius: INNER_RADIUS_MI * MILES_TO_METERS,
        color: "#1E6B45",
        weight: 3,
        fillColor: "#1E6B45",
        fillOpacity: 0.26
      })
        .addTo(leafletMap)
        .bindPopup(
          "<strong>Standard Residential Zone (~4.5 mi)</strong><br/>Wolf Ranch, Cordera, Briargate, Pine Creek, Research Pkwy &amp; Powers Blvd. Upfront <em>Starting at</em> pricing."
        );

      const pin = window.L.circleMarker(CENTER, {
        radius: 8,
        color: "#FFFFFF",
        weight: 2.5,
        fillColor: "#0F2A4A",
        fillOpacity: 1
      }).addTo(leafletMap);

      pin.bindPopup(
        "<strong>Peaks Exterior Solutions Center</strong><br/>Wolf Ranch / Powers Corridor, Colorado Springs, CO 80924"
      );

      leafletMap.fitBounds(outerCircle.getBounds(), { padding: [16, 16] });
      applyZoneFocus(activeZone);
    } catch (_) {
      leafletMap = null;
      renderSvgFallback();
    }
  }

  function loadLeafletIfAllowed() {
    if (window.L) {
      initLeaflet();
      return;
    }

    const cssId = "peaks-leaflet-css";
    if (!document.getElementById(cssId)) {
      const link = document.createElement("link");
      link.id = cssId;
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      link.crossOrigin = "";
      link.onerror = () => {};
      document.head.appendChild(link);
    }

    const scriptId = "peaks-leaflet-js";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.crossOrigin = "";
      script.async = true;
      script.onload = () => initLeaflet();
      script.onerror = () => {
        // Keep the crisp layered SVG fallback silently with zero uncaught errors
      };
      document.head.appendChild(script);
    }
  }

  // Always paint the crisp interactive SVG fallback immediately so there is never an empty box
  renderSvgFallback();
  updateLinks("");
  updateZoneMessage("");

  zoneButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyZoneFocus(btn.getAttribute("data-map-zone") || "all");
    });
  });

  if (checkBtn) {
    checkBtn.addEventListener("click", () => {
      const val = addressInput ? addressInput.value : "";
      updateLinks(val);
      updateZoneMessage(val);
    });
  }

  if (addressInput) {
    addressInput.addEventListener("input", () => {
      updateLinks(addressInput.value);
    });
    addressInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        updateLinks(addressInput.value);
        updateZoneMessage(addressInput.value);
      }
    });
  }

  if (chatBtn) {
    chatBtn.addEventListener("click", () => {
      const addr = addressInput ? addressInput.value.trim() : "";
      const zoneText =
        activeZone === "commercial" ? "Commercial / HOA custom quote" : "exterior service quote";
      window.dispatchEvent(
        new CustomEvent("peaks:open-chatbot", {
          detail: {
            prefillMessage: addr
              ? `Hi, I'm requesting a ${zoneText} for ${addr}.`
              : `Hi, I'm checking availability in the Wolf Ranch / Powers Corridor service area for a ${zoneText}.`
          }
        })
      );
    });
  }

  // Upgrade cleanly to interactive Leaflet map when external CDN is reachable
  loadLeafletIfAllowed();
})();
