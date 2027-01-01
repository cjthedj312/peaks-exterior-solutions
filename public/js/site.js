// Peaks Exterior Solutions — Site Interactions, Calculators & Hiring Form
(() => {
  const DISCLAIMER =
    "Starting prices shown. Final quote may vary by size, slope, snow depth, or condition.";
  const CONTACT_EMAIL = "cj.the.dj3569@gmail.com";

  // 1. Current Year
  const yearEl = document.getElementById("year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  // 2. Mobile Navigation Toggle
  const navToggle = document.querySelector(".nav-toggle");
  const primaryNav = document.getElementById("primary-nav");
  if (navToggle && primaryNav) {
    navToggle.addEventListener("click", () => {
      const nextOpen = navToggle.getAttribute("aria-expanded") !== "true";
      navToggle.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      primaryNav.classList.toggle("is-open", nextOpen);
    });
  }

  // 3. Accessible FAQ Accordion
  document.querySelectorAll(".faq-question").forEach((btn) => {
    btn.addEventListener("click", () => {
      const expanded = btn.getAttribute("aria-expanded") === "true";
      const panelId = btn.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      btn.setAttribute("aria-expanded", expanded ? "false" : "true");
      if (panel) {
        panel.hidden = expanded;
      }
    });
  });

  // 4. Non-hiding scroll polish
  if ("IntersectionObserver" in window) {
    const cards = Array.from(document.querySelectorAll("[data-reveal]"));
    if (cards.length) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              io.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08 }
      );
      cards.forEach((el) => {
        el.classList.add("reveal-ready");
        io.observe(el);
      });
    }
  }

  // 5. Quick Quote Estimator (index.html)
  const quickForm = document.getElementById("quick-estimator-form");
  if (quickForm) {
    const serviceSel = document.getElementById("est-service");
    const sizeSel = document.getElementById("est-size");
    const slopeCheck = document.getElementById("est-slope");
    const meltCheck = document.getElementById("est-melt");
    const outPrice = document.getElementById("est-price");
    const outNote = document.getElementById("est-note");
    const bookLink = document.getElementById("est-book-link");
    const chatBtn = document.getElementById("est-chat-btn");

    const BASE = {
      snow: { label: "Snow Shoveling + Ice Melt", intro: 35, reg: 45, unit: "visit" },
      wash: { label: "Driveway Pressure Washing", intro: 99, reg: 125, unit: "visit" },
      bins: { label: "Trash Bin Sanitizing (2 Bins)", intro: 29, reg: 40, unit: "visit" },
      lawn: { label: "Lawn Mowing & Edging", intro: 39, reg: 45, unit: "visit" },
      cleanup: { label: "Yard Debris & Overgrowth Cleanup", intro: 119, reg: 119, unit: "visit" },
      "snow-pass": { label: "Priority Snow Pass (Dec–Mar)", intro: 99, reg: 99, unit: "mo" },
      bundle: { label: "Flagship All-Season Peaks Bundle", intro: 179, reg: 179, unit: "mo" }
    };

    const updateQuickEstimate = () => {
      const key = serviceSel ? serviceSel.value : "snow";
      const info = BASE[key] || BASE.snow;
      let total = info.intro;
      const notes = [];

      if (sizeSel && sizeSel.value === "large") {
        total += key === "bins" ? 10 : key === "snow" ? 30 : 25;
        notes.push("larger lot / 3+ car / heavy snow");
      }
      if (slopeCheck && slopeCheck.checked) {
        total += 15;
        notes.push("steep slope / extra steps");
      }
      if (meltCheck && meltCheck.checked) {
        total += 15;
        notes.push("concrete-safe ice melt / spot add-on");
      }

      const suffix = info.unit === "mo" ? "/mo" : "";
      const quoteStr = `Starting at $${total}${suffix}`;
      if (outPrice) outPrice.textContent = quoteStr;
      if (outNote) {
        outNote.textContent = `${info.label}${notes.length ? ` (${notes.join(", ")})` : ""}. ${DISCLAIMER}`;
      }
      if (bookLink) {
        const params = new URLSearchParams({
          service: info.label,
          quote: quoteStr
        });
        bookLink.href = `/booking.html?${params.toString()}`;
      }
    };

    quickForm.addEventListener("change", updateQuickEstimate);
    quickForm.addEventListener("input", updateQuickEstimate);
    updateQuickEstimate();

    if (chatBtn) {
      chatBtn.addEventListener("click", () => {
        const key = serviceSel ? serviceSel.value : "snow";
        const info = BASE[key] || BASE.snow;
        const quoteStr = outPrice ? outPrice.textContent : `Starting at $${info.intro}`;
        window.dispatchEvent(
          new CustomEvent("peaks:open-chatbot", {
            detail: {
              prefillMessage: `Hi, I'm interested in ${info.label} (${quoteStr}) in Wolf Ranch / Powers Corridor.`
            }
          })
        );
      });
    }
  }

  // 6. Pricing Page Seasonal Filter & Interactive Bundle Calculator (pricing.html)
  const filterTabs = Array.from(document.querySelectorAll(".filter-tab[data-filter]"));
  const filterCards = Array.from(document.querySelectorAll("[data-season-tags]"));
  if (filterTabs.length && filterCards.length) {
    const applyFilter = (tag) => {
      filterTabs.forEach((btn) => {
        const active = btn.getAttribute("data-filter") === tag;
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
      filterCards.forEach((card) => {
        const tags = (card.getAttribute("data-season-tags") || "").split(/\s+/);
        const visible = tag === "all" || tags.includes(tag);
        card.classList.toggle("is-hidden-filter", !visible);
      });
    };

    filterTabs.forEach((btn) => {
      btn.addEventListener("click", () => applyFilter(btn.getAttribute("data-filter") || "all"));
    });
  }

  const calcForm = document.getElementById("pricing-calculator-form");
  if (calcForm) {
    const baseSel = document.getElementById("calc-base");
    const addonBoxes = Array.from(calcForm.querySelectorAll("input[data-addon-price]"));
    const referralBox = document.getElementById("calc-referral");
    const calcTotalEl = document.getElementById("calc-total");
    const calcBreakdownEl = document.getElementById("calc-breakdown");
    const calcBookLink = document.getElementById("calc-book-link");

    const updateCalc = () => {
      const selectedOption = baseSel ? baseSel.options[baseSel.selectedIndex] : null;
      const basePrice = Number(selectedOption ? selectedOption.getAttribute("data-price") : 35) || 35;
      const unit = (selectedOption && selectedOption.getAttribute("data-unit")) || "";
      const baseLabel = (selectedOption && selectedOption.textContent) || "Snow Shoveling";
      const isBundle = selectedOption && selectedOption.value === "bundle";

      let addonSum = 0;
      const pickedAddons = [];
      addonBoxes.forEach((box) => {
        if (box.checked) {
          const p = Number(box.getAttribute("data-addon-price")) || 0;
          addonSum += isBundle ? Math.round(p * 0.9) : p;
          pickedAddons.push(box.getAttribute("data-addon-label") || "Add-on");
        }
      });

      const total = basePrice + addonSum;
      const quoteStr = `Starting at $${total}${unit}`;
      if (calcTotalEl) calcTotalEl.textContent = quoteStr;

      const refNote =
        referralBox && referralBox.checked
          ? " + Neighbor Referral Credit ($15 off for both neighbors)"
          : "";
      if (calcBreakdownEl) {
        calcBreakdownEl.textContent = `${baseLabel}${pickedAddons.length ? ` + ${pickedAddons.join(", ")}` : ""}${refNote}. ${DISCLAIMER}`;
      }

      if (calcBookLink) {
        const params = new URLSearchParams({
          service: baseLabel,
          quote: quoteStr
        });
        calcBookLink.href = `/booking.html?${params.toString()}`;
      }
    };

    calcForm.addEventListener("change", updateCalc);
    updateCalc();
  }

  // 7. Helper: Copy & Mailto Confirmation Card Builder
  function renderFallbackCard(container, opts) {
    const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
      opts.subject
    )}&body=${encodeURIComponent(opts.summaryText)}`;

    container.innerHTML = "";
    const banner = document.createElement("div");
    banner.className = "status-banner";
    banner.setAttribute("role", "status");

    const title = document.createElement("h2");
    title.textContent = opts.title;
    banner.appendChild(title);

    const msg = document.createElement("p");
    msg.style.marginTop = "0.45rem";
    msg.textContent = opts.message;
    banner.appendChild(msg);

    if (opts.notice) {
      const noticeP = document.createElement("p");
      noticeP.style.marginTop = "0.45rem";
      noticeP.style.fontWeight = "600";
      noticeP.textContent = opts.notice;
      banner.appendChild(noticeP);
    }

    if (opts.isFallback) {
      const actions = document.createElement("div");
      actions.className = "fallback-actions";

      const mailLink = document.createElement("a");
      mailLink.className = "btn btn-primary btn-sm";
      mailLink.href = mailtoHref;
      mailLink.textContent = `Email Summary to ${CONTACT_EMAIL}`;
      actions.appendChild(mailLink);

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-secondary btn-sm";
      copyBtn.textContent = "Copy Summary";
      copyBtn.addEventListener("click", async () => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(opts.summaryText);
            copyBtn.textContent = "Copied!";
          }
        } catch (_) {
          copyBtn.textContent = "Copy below";
        }
      });
      actions.appendChild(copyBtn);
      banner.appendChild(actions);

      const pre = document.createElement("pre");
      pre.className = "summary-pre";
      pre.textContent = opts.summaryText;
      banner.appendChild(pre);
    }

    container.appendChild(banner);
    container.hidden = false;
  }

  window.peaksRenderLeadConfirmation = renderFallbackCard;

  // 8. Hiring Application Form (hiring.html)
  const hiringForm = document.getElementById("hiring-form");
  if (hiringForm) {
    const statusBox = document.getElementById("hiring-status");
    const submitBtn = document.getElementById("hiring-submit");

    hiringForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!statusBox) return;

      const formData = new FormData(hiringForm);
      const name = String(formData.get("name") || "").trim();
      const email = String(formData.get("email") || "").trim();
      const phone = String(formData.get("phone") || "").trim();
      const ageGroup = String(formData.get("ageGroup") || "").trim();
      const neighborhood = String(formData.get("neighborhood") || "").trim();
      const availability = String(formData.get("availability") || "").trim();
      const transport = String(formData.get("transport") || "").trim();
      const notes = String(formData.get("notes") || "").trim();
      const parentApproved = Boolean(formData.get("parentApproved"));
      const companyWebsite = String(formData.get("company_website") || "").trim();

      const errors = [];
      if (name.length < 2) errors.push("Please enter your full name.");
      if (!email && !phone) errors.push("Please provide an email address or phone number.");
      if (!availability) errors.push("Please list your weekly availability.");
      if (!parentApproved) {
        errors.push("Parent/guardian approval & ground-level safety agreement must be checked.");
      }

      if (errors.length) {
        statusBox.innerHTML = `<div class="status-banner status-banner--error" role="alert"><strong>Please check your application:</strong> ${errors.join(" ")}</div>`;
        statusBox.hidden = false;
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Submitting Application...";
      }

      const payload = {
        name,
        email,
        phone,
        ageGroup,
        neighborhood,
        availability,
        transport,
        notes,
        parentApproved,
        company_website: companyWebsite
      };

      const summaryText = [
        "Peaks Exterior Solutions — Crew Application",
        `Name: ${name}`,
        `Email: ${email || "(not provided)"}`,
        `Phone: ${phone || "(not provided)"}`,
        `Student / Age Group: ${ageGroup}`,
        `Neighborhood: ${neighborhood || "Wolf Ranch / Powers Corridor"}`,
        `Availability: ${availability}`,
        `Transportation / Experience: ${transport || "(not provided)"}`,
        `Parent-Approved & Ground-Level Safety Agreed: ${parentApproved ? "Yes" : "No"}`,
        `Notes: ${notes || "(none)"}`
      ].join("\n");

      try {
        const res = await fetch("/api/hiring", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok || !data.ok) {
          const serverErrors = data.errors
            ? Object.values(data.errors).join(" ")
            : data.error || "Unable to submit application.";
          statusBox.innerHTML = `<div class="status-banner status-banner--error" role="alert"><strong>Submission error:</strong> ${serverErrors}</div>`;
          statusBox.hidden = false;
          return;
        }

        const isFallback = data.persistedTo === "unconfigured_fallback";
        renderFallbackCard(statusBox, {
          title: isFallback
            ? "Application Ready — Send Backup Email to Complete"
            : `Application Received (${data.applicationId || "Confirmed"})`,
          message:
            data.message ||
            "Thanks for applying to join the Peaks Exterior Solutions local crew in Wolf Ranch / Powers Corridor.",
          notice: data.deliveryNotice || "",
          isFallback,
          subject: `Peaks Crew Application — ${name}`,
          summaryText: `${summaryText}\nApplication Ref: ${data.applicationId || "pending"}`
        });
        hiringForm.reset();
      } catch (_) {
        renderFallbackCard(statusBox, {
          title: "Connection Fallback — Email Your Crew Application",
          message:
            "We could not reach the live submission endpoint right now. Use the 1-click email button or Copy Summary below so your application is never lost.",
          notice: "",
          isFallback: true,
          subject: `Peaks Crew Application — ${name}`,
          summaryText
        });
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Submit Crew Application";
        }
      }
    });
  }
})();
