// Peaks Exterior Solutions — Booking Form, Prefill Hydration & Photo Compression
(() => {
  const DISCLAIMER =
    "Starting prices shown. Final quote may vary by size, slope, snow depth, or condition.";
  const CONTACT_EMAIL = "cj.the.dj3569@gmail.com";
  const MAX_PHOTOS = 3;
  const MAX_PHOTO_BYTES = 350 * 1024;
  const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

  const form = document.getElementById("booking-form");
  if (!form) return;

  const nameInput = document.getElementById("book-name");
  const emailInput = document.getElementById("book-email");
  const phoneInput = document.getElementById("book-phone");
  const addressInput = document.getElementById("book-address");
  const serviceInput = document.getElementById("book-service");
  const quoteInput = document.getElementById("book-quote");
  const preferredDateInput = document.getElementById("book-date");
  const notesInput = document.getElementById("book-notes");
  const referralInput = document.getElementById("book-referral");
  const hpInput = document.getElementById("book-hp");
  const photoInput = document.getElementById("book-photos");
  const photoPreview = document.getElementById("book-photo-preview");
  const photoCount = document.getElementById("book-photo-count");
  const photoGuidanceBox = document.getElementById("book-photo-guidance");
  const prefillBanner = document.getElementById("book-prefill-banner");
  const statusBox = document.getElementById("booking-status");
  const submitBtn = document.getElementById("booking-submit");

  const attachedPhotos = [];

  // 1. Hydrate from sessionStorage.peaks_booking_prefill + URL query params
  let storedPrefill = null;
  try {
    const raw = sessionStorage.getItem("peaks_booking_prefill");
    if (raw) storedPrefill = JSON.parse(raw);
  } catch (_) {}

  const params = new URLSearchParams(window.location.search);
  const prefill = {
    name: params.get("name") || (storedPrefill && storedPrefill.name) || "",
    address: params.get("address") || (storedPrefill && storedPrefill.address) || "",
    service: params.get("service") || (storedPrefill && storedPrefill.service) || "",
    quote: params.get("quote") || (storedPrefill && storedPrefill.quote) || "",
    notes: params.get("notes") || (storedPrefill && storedPrefill.notes) || "",
    requestedPhotos:
      (storedPrefill && Array.isArray(storedPrefill.requestedPhotos)
        ? storedPrefill.requestedPhotos
        : []) || []
  };

  if (prefill.name && nameInput) nameInput.value = prefill.name;
  if (prefill.address && addressInput) addressInput.value = prefill.address;
  if (prefill.notes && notesInput) notesInput.value = prefill.notes;

  if (prefill.service && serviceInput) {
    const matchOption = Array.from(serviceInput.options).find(
      (opt) =>
        opt.value.toLowerCase() === prefill.service.toLowerCase() ||
        opt.textContent.toLowerCase().includes(prefill.service.toLowerCase()) ||
        prefill.service.toLowerCase().includes(opt.value.toLowerCase())
    );
    if (matchOption) {
      serviceInput.value = matchOption.value;
    } else {
      const customOpt = document.createElement("option");
      customOpt.value = prefill.service;
      customOpt.textContent = prefill.service;
      serviceInput.appendChild(customOpt);
      serviceInput.value = prefill.service;
    }
  }

  if (prefill.quote && quoteInput) {
    const normalizedQuote = prefill.quote.includes("Starting at")
      ? prefill.quote
      : `Starting at ${prefill.quote}`;
    quoteInput.value = normalizedQuote;
  }

  if (prefillBanner && (prefill.service || prefill.quote || prefill.address)) {
    prefillBanner.hidden = false;
    prefillBanner.textContent = `Prefilled from your quote: ${prefill.service || "Exterior Service"}${
      prefill.quote ? ` (${quoteInput ? quoteInput.value : prefill.quote})` : ""
    }${prefill.address ? ` at ${prefill.address}` : ""}. ${DISCLAIMER}`;
  }

  if (photoGuidanceBox && prefill.requestedPhotos.length) {
    photoGuidanceBox.hidden = false;
    photoGuidanceBox.innerHTML = "";
    const title = document.createElement("strong");
    title.textContent = "Recommended area photos for your quote:";
    photoGuidanceBox.appendChild(title);
    const ul = document.createElement("ul");
    ul.style.margin = "0.35rem 0 0";
    ul.style.paddingLeft = "1.2rem";
    prefill.requestedPhotos.forEach((tip) => {
      const li = document.createElement("li");
      li.textContent = tip;
      ul.appendChild(li);
    });
    photoGuidanceBox.appendChild(ul);
  }

  // 2. Client-side JPEG compression <= 350 KB
  function estimateDataUrlBytes(dataUrl) {
    const parts = String(dataUrl || "").split(",");
    if (parts.length < 2) return 0;
    return Math.ceil((parts[1].length * 3) / 4);
  }

  async function compressPhoto(file) {
    if (!ALLOWED_MIMES.has(file.type)) {
      throw new Error(`${file.name}: please upload JPEG, PNG, or WebP files only.`);
    }
    const blobUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Unable to load ${file.name}`));
        el.src = blobUrl;
      });
      const maxSide = 1280;
      let width = img.naturalWidth || img.width || 800;
      let height = img.naturalHeight || img.height || 600;
      if (width > maxSide || height > maxSide) {
        const scale = Math.min(maxSide / width, maxSide / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      let quality = 0.82;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (estimateDataUrlBytes(dataUrl) > MAX_PHOTO_BYTES && quality > 0.36) {
        quality -= 0.12;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (estimateDataUrlBytes(dataUrl) > MAX_PHOTO_BYTES) {
        canvas.width = Math.max(1, Math.round(width * 0.72));
        canvas.height = Math.max(1, Math.round(height * 0.72));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL("image/jpeg", 0.64);
      }
      const finalBytes = estimateDataUrlBytes(dataUrl);
      if (finalBytes > MAX_PHOTO_BYTES) {
        throw new Error(`${file.name} exceeds 350 KB after compression.`);
      }
      return {
        name: file.name.replace(/\.[^.]+$/, "") + ".jpg",
        mimeType: "image/jpeg",
        sizeBytes: finalBytes,
        dataUrl
      };
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  function renderPhotos() {
    if (photoCount) {
      photoCount.textContent = `${attachedPhotos.length} / ${MAX_PHOTOS} photos attached (max 350 KB each)`;
    }
    if (!photoPreview) return;
    photoPreview.innerHTML = "";
    attachedPhotos.forEach((p, idx) => {
      const card = document.createElement("div");
      card.className = "photo-thumb-card";

      const img = document.createElement("img");
      img.src = p.dataUrl;
      img.alt = `Uploaded area photo ${idx + 1}: ${p.name}`;
      card.appendChild(img);

      const meta = document.createElement("div");
      meta.className = "photo-thumb-meta";
      const kb = document.createElement("span");
      kb.textContent = `${Math.max(1, Math.round(p.sizeBytes / 1024))} KB`;
      meta.appendChild(kb);

      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "photo-remove-btn";
      rm.textContent = "Remove";
      rm.addEventListener("click", () => {
        attachedPhotos.splice(idx, 1);
        renderPhotos();
      });
      meta.appendChild(rm);

      card.appendChild(meta);
      photoPreview.appendChild(card);
    });
  }

  if (photoInput) {
    photoInput.addEventListener("change", async () => {
      const files = Array.from(photoInput.files || []);
      photoInput.value = "";
      for (const file of files) {
        if (attachedPhotos.length >= MAX_PHOTOS) {
          if (statusBox) {
            statusBox.innerHTML = `<div class="status-banner status-banner--error" role="alert">Maximum of ${MAX_PHOTOS} photos allowed per booking request.</div>`;
            statusBox.hidden = false;
          }
          break;
        }
        try {
          const item = await compressPhoto(file);
          attachedPhotos.push(item);
        } catch (err) {
          if (statusBox) {
            statusBox.innerHTML = `<div class="status-banner status-banner--error" role="alert">${
              (err && err.message) || "Photo upload failed."
            }</div>`;
            statusBox.hidden = false;
          }
        }
      }
      renderPhotos();
    });
  }

  // 3. Submit Booking Request
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!statusBox) return;

    const name = nameInput ? nameInput.value.trim() : "";
    const email = emailInput ? emailInput.value.trim() : "";
    const phone = phoneInput ? phoneInput.value.trim() : "";
    const address = addressInput ? addressInput.value.trim() : "";
    const service = serviceInput ? serviceInput.value.trim() : "";
    const quote = quoteInput ? quoteInput.value.trim() : "";
    const preferredDate = preferredDateInput ? preferredDateInput.value.trim() : "";
    const notes = notesInput ? notesInput.value.trim() : "";
    const referralCode = referralInput ? referralInput.value.trim() : "";
    const companyWebsite = hpInput ? hpInput.value.trim() : "";

    const errors = [];
    if (name.length < 2) errors.push("Please enter your full name.");
    if (address.length < 4) errors.push("Please enter your street address in Colorado Springs.");
    if (!service) errors.push("Please select a service.");
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const phoneDigits = phone.replace(/\D/g, "");
    if (!emailValid && phoneDigits.length < 7) {
      errors.push("Please enter a valid email address or phone number.");
    }

    if (errors.length) {
      statusBox.innerHTML = `<div class="status-banner status-banner--error" role="alert"><strong>Please check your request:</strong> ${errors.join(" ")}</div>`;
      statusBox.hidden = false;
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Submitting Request...";
    }

    const payload = {
      name,
      email,
      phone,
      address,
      service,
      quoteEstimate: quote,
      preferredDate,
      notes,
      referralCode,
      company_website: companyWebsite,
      photos: attachedPhotos.map((p) => ({
        name: p.name,
        mimeType: p.mimeType,
        dataUrl: p.dataUrl
      }))
    };

    const summaryText = [
      "Peaks Exterior Solutions — Quote & Booking Request",
      `Name: ${name}`,
      `Email: ${email || "(not provided)"}`,
      `Phone: ${phone || "(not provided)"}`,
      `Street Address: ${address}`,
      `Service: ${service}`,
      `Estimated Rate: ${quote || "Starting at schedule"}`,
      `Preferred Window: ${preferredDate || "Next available route window"}`,
      `Neighbor Referral ($15/$15): ${referralCode || "(none)"}`,
      `Photos Attached: ${attachedPhotos.length}`,
      `Notes: ${notes || "(none)"}`,
      `Disclaimer: ${DISCLAIMER}`
    ].join("\n");

    const showConfirmation = (opts) => {
      if (typeof window.peaksRenderLeadConfirmation === "function") {
        window.peaksRenderLeadConfirmation(statusBox, opts);
      } else {
        statusBox.innerHTML = `<div class="status-banner" role="status"><h2>${opts.title}</h2><p>${opts.message}</p><p><a href="mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
          opts.subject
        )}&body=${encodeURIComponent(opts.summaryText)}">Email Summary to ${CONTACT_EMAIL}</a></p></div>`;
        statusBox.hidden = false;
      }
    };

    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.ok) {
        const msg = data.errors
          ? Object.values(data.errors).join(" ")
          : data.error || "Unable to submit booking request.";
        statusBox.innerHTML = `<div class="status-banner status-banner--error" role="alert"><strong>Submission error:</strong> ${msg}</div>`;
        statusBox.hidden = false;
        return;
      }

      const isFallback = data.persistedTo === "unconfigured_fallback";
      showConfirmation({
        title: isFallback
          ? "Request Prepared — Click Email Summary to Complete"
          : `Quote & Booking Received (${data.bookingId || "Confirmed"})`,
        message:
          data.message ||
          `We received your request for ${service}. ${DISCLAIMER}`,
        notice: data.deliveryNotice || "",
        isFallback,
        subject: `Peaks Quote Request — ${service} (${address})`,
        summaryText: `${summaryText}\nBooking Ref: ${data.bookingId || "pending"}`
      });

      form.reset();
      attachedPhotos.length = 0;
      renderPhotos();
      try {
        sessionStorage.removeItem("peaks_booking_prefill");
      } catch (_) {}
    } catch (_) {
      showConfirmation({
        title: "Connection Fallback — Email Your Quote Request",
        message:
          `We could not reach the live booking server right now. Use the 1-click email button or Copy Summary below so your quote request is never dropped. ${DISCLAIMER}`,
        notice: "",
        isFallback: true,
        subject: `Peaks Quote Request — ${service} (${address})`,
        summaryText
      });
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Request 2-Minute Quote";
      }
    }
  });
})();
