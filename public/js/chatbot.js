// Peaks Exterior Solutions — AI Quote & Booking Assistant Drawer
(() => {
  const DISCLAIMER =
    "Starting prices shown. Final quote may vary by size, slope, snow depth, or condition.";
  const MAX_PHOTOS = 3;
  const MAX_PHOTO_BYTES = 350 * 1024;
  const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

  // Inject floating launcher + drawer when page has data-enable-chatbot or #chatbot-mount
  const mount = document.getElementById("chatbot-mount");
  if (!mount) return;

  let sessionId = "";
  try {
    sessionId = sessionStorage.getItem("peaks_chat_session_id") || "";
  } catch (_) {}

  const state = {
    history: [],
    photos: [],
    lastBookingPrefill: null,
    address: ""
  };

  // Build accessible drawer DOM
  mount.innerHTML = `
    <button type="button" class="chatbot-launcher" id="chatbot-launcher" aria-expanded="false" aria-controls="chatbot-drawer">
      <span aria-hidden="true">&#9968;</span>
      <span>2-Min AI Quote</span>
    </button>
    <section class="chatbot-drawer" id="chatbot-drawer" role="dialog" aria-label="Peaks Exterior AI Quote Assistant" hidden>
      <header class="chatbot-header">
        <div>
          <div class="chatbot-header-title">Peaks Quote Assistant</div>
          <div class="chatbot-header-sub">Wolf Ranch &amp; Powers • Quick, clean &amp; easy quotes</div>
        </div>
        <button type="button" class="chatbot-close" id="chatbot-close" aria-label="Close quote assistant">Close</button>
      </header>
      <div class="chatbot-context-bar">
        <div class="chatbot-address-row">
          <label for="chatbot-address" class="sr-only">Street address or ZIP in Colorado Springs</label>
          <input type="text" id="chatbot-address" placeholder="Street address or ZIP (e.g. Wolf Ranch 80924)" autocomplete="street-address" />
        </div>
        <div class="chat-chips" aria-label="Quick service prompts">
          <button type="button" class="chat-chip chat-chip-btn" data-chat-prompt="Need snow shoveling on my 2-car driveway in Wolf Ranch 80924">Snow Clear</button>
          <button type="button" class="chat-chip chat-chip-btn" data-chat-prompt="Looking for driveway pressure washing Starting at $99 intro">Driveway Wash</button>
          <button type="button" class="chat-chip chat-chip-btn" data-chat-prompt="Interested in 2-bin trash sanitizing Starting at $29 intro">2-Bin Wash</button>
          <button type="button" class="chat-chip chat-chip-btn" data-chat-prompt="Need a 5-gal concrete-safe ice-melt bucket Starting at $25 new / $18 refill">Ice-Melt Bucket</button>
          <button type="button" class="chat-chip chat-chip-btn" data-chat-prompt="Tell me about the All-Season Peaks Bundle Starting at $179/mo">All-Season Bundle</button>
          <button type="button" class="chat-chip chat-chip-btn" data-chat-prompt="Need a commercial / HOA custom quote for our property">Commercial / HOA</button>
        </div>
      </div>
      <div class="chatbot-messages" id="chatbot-messages" aria-live="polite">
        <div class="chat-msg chat-msg--assistant">Hi neighbor! Tell me what you need — residential care, ice-melt buckets &amp; treatments, or a Commercial / HOA custom quote — plus your street or ZIP (e.g. 80924). I'll give you a quick Starting at quote, check your zone, and show which photos help most.</div>
      </div>
      <form class="chatbot-form" id="chatbot-form" novalidate>
        <div class="hp-field" aria-hidden="true">
          <label for="chatbot-hp">Company Website</label>
          <input type="text" id="chatbot-hp" name="company_website" tabindex="-1" autocomplete="off" />
        </div>
        <div class="chatbot-tools-row">
          <label class="chat-photo-label" for="chatbot-photo-input">
            <span>Attach Area Photos (max 3)</span>
            <input type="file" id="chatbot-photo-input" accept="image/jpeg,image/png,image/webp" multiple class="sr-only" />
          </label>
          <span id="chatbot-photo-count" class="form-hint">0 / 3 photos</span>
        </div>
        <div id="chatbot-photo-chips" class="chat-chips"></div>
        <div class="chatbot-input-row">
          <label for="chatbot-input" class="sr-only">Message for quote assistant</label>
          <input type="text" id="chatbot-input" placeholder="Describe driveway, snow depth, or bins..." maxlength="2000" required />
          <button type="submit" class="btn btn-primary btn-sm" id="chatbot-send">Send</button>
        </div>
        <p class="form-hint">${DISCLAIMER}</p>
      </form>
    </section>
  `;

  const launcher = document.getElementById("chatbot-launcher");
  const drawer = document.getElementById("chatbot-drawer");
  const closeBtn = document.getElementById("chatbot-close");
  const addressInput = document.getElementById("chatbot-address");
  const messagesBox = document.getElementById("chatbot-messages");
  const form = document.getElementById("chatbot-form");
  const msgInput = document.getElementById("chatbot-input");
  const hpInput = document.getElementById("chatbot-hp");
  const photoInput = document.getElementById("chatbot-photo-input");
  const photoCountEl = document.getElementById("chatbot-photo-count");
  const photoChipsEl = document.getElementById("chatbot-photo-chips");
  const sendBtn = document.getElementById("chatbot-send");

  function openDrawer(prefillText) {
    drawer.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    if (prefillText && msgInput) {
      msgInput.value = prefillText;
    }
    if (msgInput) msgInput.focus();
  }

  function closeDrawer() {
    drawer.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  }

  launcher.addEventListener("click", () => {
    if (drawer.hidden) {
      openDrawer();
    } else {
      closeDrawer();
    }
  });
  closeBtn.addEventListener("click", closeDrawer);

  document.querySelectorAll("[data-open-chatbot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prompt = btn.getAttribute("data-chat-prompt") || "";
      openDrawer(prompt);
    });
  });

  window.addEventListener("peaks:open-chatbot", (e) => {
    const detail = (e && e.detail) || {};
    openDrawer(detail.prefillMessage || "");
  });

  mount.querySelectorAll("[data-chat-prompt]").forEach((chip) => {
    chip.addEventListener("click", () => {
      msgInput.value = chip.getAttribute("data-chat-prompt") || "";
      form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    });
  });

  function estimateBytesFromDataUrl(dataUrl) {
    const parts = String(dataUrl || "").split(",");
    if (parts.length < 2) return 0;
    return Math.ceil((parts[1].length * 3) / 4);
  }

  async function compressImageToJpeg(file) {
    if (!ALLOWED_MIMES.has(file.type)) {
      throw new Error(`${file.name}: please upload JPEG, PNG, or WebP images only.`);
    }
    const bitmapUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Could not read ${file.name}`));
        el.src = bitmapUrl;
      });
      const maxDim = 1280;
      let width = img.naturalWidth || img.width || 800;
      let height = img.naturalHeight || img.height || 600;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      let quality = 0.82;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (estimateBytesFromDataUrl(dataUrl) > MAX_PHOTO_BYTES && quality > 0.36) {
        quality -= 0.12;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (estimateBytesFromDataUrl(dataUrl) > MAX_PHOTO_BYTES) {
        const scale = 0.72;
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL("image/jpeg", 0.65);
      }
      if (estimateBytesFromDataUrl(dataUrl) > MAX_PHOTO_BYTES) {
        throw new Error(`${file.name} still exceeds 350 KB after compression.`);
      }
      return {
        name: file.name.replace(/\.[^.]+$/, "") + ".jpg",
        mimeType: "image/jpeg",
        dataUrl
      };
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  }

  function renderPhotoChips() {
    photoCountEl.textContent = `${state.photos.length} / ${MAX_PHOTOS} photos`;
    photoChipsEl.innerHTML = "";
    state.photos.forEach((p, idx) => {
      const chip = document.createElement("span");
      chip.className = "chat-chip";
      chip.textContent = `${p.name} `;
      const rm = document.createElement("button");
      rm.type = "button";
      rm.textContent = "×";
      rm.setAttribute("aria-label", `Remove ${p.name}`);
      rm.style.cssText =
        "border:0;background:transparent;color:#9E2A2B;font-weight:800;cursor:pointer;padding:0 2px;";
      rm.addEventListener("click", () => {
        state.photos.splice(idx, 1);
        renderPhotoChips();
      });
      chip.appendChild(rm);
      photoChipsEl.appendChild(chip);
    });
  }

  photoInput.addEventListener("change", async () => {
    const files = Array.from(photoInput.files || []);
    photoInput.value = "";
    for (const file of files) {
      if (state.photos.length >= MAX_PHOTOS) {
        appendAssistantText(`Maximum of ${MAX_PHOTOS} area photos attached.`);
        break;
      }
      try {
        const compressed = await compressImageToJpeg(file);
        state.photos.push(compressed);
      } catch (err) {
        appendAssistantText(err && err.message ? err.message : "Could not attach photo.");
      }
    }
    renderPhotoChips();
  });

  function scrollMessages() {
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  function appendUserText(text) {
    const div = document.createElement("div");
    div.className = "chat-msg chat-msg--user";
    div.textContent = text;
    messagesBox.appendChild(div);
    scrollMessages();
  }

  function getSafeHttpsUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.toString();
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function getSafeGoogleMapsUrl(rawUrl) {
    const safe = getSafeHttpsUrl(rawUrl);
    if (!safe) return null;
    try {
      const parsed = new URL(safe);
      if (
        parsed.protocol === "https:" &&
        (parsed.hostname === "www.google.com" || parsed.hostname === "maps.google.com") &&
        parsed.pathname.startsWith("/maps")
      ) {
        return parsed.toString();
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function appendSafeTextWithLinks(container, text) {
    const str = String(text || "");
    const linkRe = /(https:\/\/[^\s<>"')]+|\/booking\.html\b)/g;
    let lastIndex = 0;
    let match;
    while ((match = linkRe.exec(str)) !== null) {
      if (match.index > lastIndex) {
        container.appendChild(document.createTextNode(str.slice(lastIndex, match.index)));
      }
      const rawToken = match[0];
      const cleaned = rawToken.replace(/[.,;:!?]+$/, "");
      const trailing = rawToken.slice(cleaned.length);
      if (cleaned === "/booking.html") {
        const a = document.createElement("a");
        a.href = "/booking.html";
        a.textContent = "/booking.html";
        a.style.cssText = "color:var(--pine);font-weight:700;text-decoration:underline;";
        a.addEventListener("click", (ev) => {
          const prefill = state.lastBookingPrefill;
          if (!prefill) return;
          ev.preventDefault();
          try {
            sessionStorage.setItem("peaks_booking_prefill", JSON.stringify(prefill));
          } catch (_) {}
          const params = new URLSearchParams();
          if (prefill.service) params.set("service", prefill.service);
          if (prefill.address) params.set("address", prefill.address);
          if (prefill.quote) params.set("quote", prefill.quote);
          window.location.href = `/booking.html?${params.toString()}`;
        });
        container.appendChild(a);
      } else {
        const safeUrl = getSafeHttpsUrl(cleaned);
        if (safeUrl) {
          const a = document.createElement("a");
          a.href = safeUrl;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = cleaned;
          a.style.cssText = "color:var(--pine);font-weight:700;text-decoration:underline;word-break:break-all;";
          container.appendChild(a);
        } else {
          container.appendChild(document.createTextNode(cleaned));
        }
      }
      if (trailing) {
        container.appendChild(document.createTextNode(trailing));
      }
      lastIndex = match.index + rawToken.length;
    }
    if (lastIndex < str.length) {
      container.appendChild(document.createTextNode(str.slice(lastIndex)));
    }
  }

  function appendAssistantText(text) {
    const div = document.createElement("div");
    div.className = "chat-msg chat-msg--assistant";
    appendSafeTextWithLinks(div, text);
    messagesBox.appendChild(div);
    scrollMessages();
  }

  function appendStructuredQuoteCard(data) {
    const card = document.createElement("div");
    card.className = "chat-quote-card";

    if (data.quoteEstimate && data.quoteEstimate.rangeLabel) {
      const badge = document.createElement("div");
      badge.className = "chat-quote-badge";
      const label = data.quoteEstimate.rangeLabel.includes("Starting at")
        ? data.quoteEstimate.rangeLabel
        : `Starting at ${data.quoteEstimate.rangeLabel}`;
      badge.textContent = `${data.quoteEstimate.serviceLabel || "Estimate"}: ${label}`;
      card.appendChild(badge);
    }

    if (data.mapContext && (data.mapContext.formattedAddress || data.mapContext.neighborhood)) {
      const zone =
        data.mapContext.serviceZone ||
        (data.mapContext.inTargetTerritory ? "residential_core" : "commercial_or_extended");

      const zoneBadge = document.createElement("div");
      const isCore = zone === "residential_core";
      zoneBadge.textContent = isCore
        ? "Residential Service Zone"
        : "Extended / Commercial Quote Zone";
      zoneBadge.style.cssText = isCore
        ? "display:inline-block;margin-top:0.25rem;margin-bottom:0.2rem;padding:0.16rem 0.5rem;border-radius:999px;font-size:0.72rem;font-weight:700;background:var(--mint-soft);color:var(--pine);border:1px solid var(--pine);"
        : "display:inline-block;margin-top:0.25rem;margin-bottom:0.2rem;padding:0.16rem 0.5rem;border-radius:999px;font-size:0.72rem;font-weight:700;background:#FEF3C7;color:#92400E;border:1px solid #D97706;";
      card.appendChild(zoneBadge);

      const loc = document.createElement("div");
      loc.style.fontWeight = "600";
      loc.style.marginTop = "0.15rem";
      loc.textContent = data.mapContext.formattedAddress || data.mapContext.neighborhood;
      card.appendChild(loc);

      const safeMapsUrl = getSafeGoogleMapsUrl(data.mapContext.googleMapsUrl);
      if (safeMapsUrl) {
        const mapsLink = document.createElement("a");
        mapsLink.href = safeMapsUrl;
        mapsLink.target = "_blank";
        mapsLink.rel = "noopener noreferrer";
        mapsLink.textContent = "Open in Google Maps";
        mapsLink.style.cssText =
          "display:inline-flex;align-items:center;gap:0.25rem;margin-top:0.35rem;padding:0.22rem 0.55rem;border-radius:5px;border:1px solid var(--navy);background:#FFFFFF;color:var(--navy);font-size:0.75rem;font-weight:700;text-decoration:none;";
        card.appendChild(mapsLink);
      }

      if (
        data.mapContext.streetViewAvailable === true &&
        typeof data.mapContext.streetViewProxyPath === "string" &&
        data.mapContext.streetViewProxyPath.startsWith("/api/streetview?")
      ) {
        const img = document.createElement("img");
        img.className = "chat-streetview-img";
        img.src = data.mapContext.streetViewProxyPath;
        img.alt = `Street view near ${data.mapContext.formattedAddress || "your property"}`;
        img.loading = "lazy";
        card.appendChild(img);
      }
    }

    if (Array.isArray(data.requestedPhotos) && data.requestedPhotos.length) {
      const pTitle = document.createElement("div");
      pTitle.style.fontWeight = "700";
      pTitle.style.marginTop = "0.45rem";
      pTitle.textContent = "Helpful area photos to attach:";
      card.appendChild(pTitle);

      const chips = document.createElement("div");
      chips.className = "chat-chips";
      data.requestedPhotos.forEach((item) => {
        const chip = document.createElement("span");
        chip.className = "chat-chip";
        chip.textContent = item;
        chips.appendChild(chip);
      });
      card.appendChild(chips);
    }

    const disc = document.createElement("div");
    disc.className = "form-hint";
    disc.style.marginTop = "0.45rem";
    disc.textContent = data.disclaimer || DISCLAIMER;
    card.appendChild(disc);

    const prefill = data.bookingPrefill || {
      name: (data.qualificationState && data.qualificationState.leadName) || "",
      address:
        (data.qualificationState && data.qualificationState.address) ||
        addressInput.value.trim(),
      service:
        (data.quoteEstimate && data.quoteEstimate.serviceLabel) ||
        (data.qualificationState && data.qualificationState.service) ||
        "",
      quote:
        (data.quoteEstimate && data.quoteEstimate.rangeLabel) || "",
      notes: (data.quoteEstimate && data.quoteEstimate.notes) || "",
      requestedPhotos: data.requestedPhotos || []
    };
    state.lastBookingPrefill = prefill;

    const bookBtn = document.createElement("button");
    bookBtn.type = "button";
    bookBtn.setAttribute("data-chatbot-book", "true");
    bookBtn.className = "btn btn-primary btn-sm";
    bookBtn.style.marginTop = "0.55rem";
    bookBtn.style.width = "100%";
    bookBtn.textContent = "Continue to Booking ->";
    bookBtn.addEventListener("click", () => {
      try {
        sessionStorage.setItem("peaks_booking_prefill", JSON.stringify(prefill));
      } catch (_) {}
      const params = new URLSearchParams();
      if (prefill.service) params.set("service", prefill.service);
      if (prefill.address) params.set("address", prefill.address);
      if (prefill.quote) params.set("quote", prefill.quote);
      window.location.href = `/booking.html?${params.toString()}`;
    });
    card.appendChild(bookBtn);

    messagesBox.appendChild(card);
    scrollMessages();
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const message = msgInput.value.trim();
    if (!message) return;

    const address = addressInput.value.trim();
    appendUserText(message);
    msgInput.value = "";
    sendBtn.disabled = true;
    sendBtn.textContent = "...";

    const payload = {
      sessionId: sessionId || undefined,
      message,
      company_website: hpInput.value.trim(),
      history: state.history.slice(-8),
      context: {
        address: address || undefined,
        photos: state.photos.slice(0, MAX_PHOTOS)
      }
    };

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        appendAssistantText(
          data.error || "Please double-check your message or photos and try again."
        );
        return;
      }

      if (data.sessionId) {
        sessionId = data.sessionId;
        try {
          sessionStorage.setItem("peaks_chat_session_id", sessionId);
        } catch (_) {}
      }

      state.history.push({ role: "user", content: message });
      if (data.reply) {
        state.history.push({ role: "assistant", content: data.reply });
        appendAssistantText(data.reply);
      }
      appendStructuredQuoteCard(data);
    } catch (_) {
      appendAssistantText(
        `Quick quote estimate fallback: Core services are Starting at $29 (2 bins), Starting at $35 (0-4" snow), Starting at $39 (mowing), and Starting at $99 (driveway wash). ${DISCLAIMER} Use /booking.html or email cj.the.dj3569@gmail.com anytime.`
      );
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = "Send";
    }
  });
})();
