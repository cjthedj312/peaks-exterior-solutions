// Interactive 2.5D/3D Front Range & Residential Lot Visualizer (Zero CDN dependencies)
(() => {
  const stage = document.getElementById("peaks-3d-stage");
  const canvas = document.getElementById("peaks-3d-canvas");
  if (!stage || !canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const captionTitle = document.getElementById("peaks-3d-mode-label");
  const captionRate = document.getElementById("peaks-3d-rate-label");
  const modeButtons = Array.from(document.querySelectorAll(".mode-btn[data-peaks-mode]"));
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const MODES = {
    snow: {
      label: "Winter Snow Clear + Concrete-Safe Melt",
      rate: "Starting at $35 intro • Priority Pass Starting at $99/mo",
      skyTop: "#DCE9F4",
      skyBottom: "#F4F6F8",
      lotFill: "#EEF3F7",
      drivewayFill: "#FFFFFF",
      peakLeft: "#0F2A4A",
      peakRight: "#1E6B45",
      accent: "#6FD49E",
      particleType: "snow"
    },
    wash: {
      label: "Plain-Water Driveway Wash + 2-Bin Sanitizing",
      rate: "Wash Starting at $99 intro • 2 Bins Starting at $29 intro",
      skyTop: "#E8F4EE",
      skyBottom: "#F4F6F8",
      lotFill: "#DCEBE3",
      drivewayFill: "#E5EEF4",
      peakLeft: "#0F2A4A",
      peakRight: "#1E6B45",
      accent: "#6FD49E",
      particleType: "water"
    },
    lawn: {
      label: "Quiet Electric Lawn Mowing + All-Season Care",
      rate: "First Cut Starting at $39 • Bundle Starting at $179/mo",
      skyTop: "#E5F3EB",
      skyBottom: "#F4F6F8",
      lotFill: "#CBE6D7",
      drivewayFill: "#E6EBF0",
      peakLeft: "#0F2A4A",
      peakRight: "#1E6B45",
      accent: "#6FD49E",
      particleType: "sun"
    }
  };

  let currentMode = "snow";
  let yaw = -0.34;
  let pitch = 0.42;
  let targetYaw = -0.34;
  let targetPitch = 0.42;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let time = 0;
  let rafId = 0;

  const particles = Array.from({ length: 28 }, (_, idx) => ({
    x: ((idx * 37) % 100) / 100,
    y: ((idx * 53) % 100) / 100,
    r: 1.5 + (idx % 3) * 0.9,
    speed: 0.25 + (idx % 5) * 0.1
  }));

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(220, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  function project(pt, w, h) {
    const [x, y, z] = pt;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);

    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;

    const camDist = 6.8;
    const scale = Math.min(w, h) * 1.12 / (camDist + z2);
    return [w * 0.5 + x1 * scale, h * 0.62 - y2 * scale, z2];
  }

  function drawPoly(points, fill, stroke = "#0F2A4A", lineWidth = 1.4) {
    if (!points.length) return;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i][0], points[i][1]);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }

  function drawBackdropPeaks(w, h, cfg) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, cfg.skyTop);
    grad.addColorStop(1, cfg.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle topo rings in sky corner
    ctx.save();
    ctx.strokeStyle = "rgba(15, 42, 74, 0.08)";
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i += 1) {
      ctx.beginPath();
      ctx.ellipse(w * 0.86, h * 0.14, i * 26, i * 14, -0.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    const parallaxX = yaw * 24;
    // Distant Front Range silhouette
    drawPoly(
      [
        [0, h * 0.55],
        [w * 0.16 + parallaxX * 0.4, h * 0.24],
        [w * 0.34 + parallaxX * 0.4, h * 0.42],
        [w * 0.54 + parallaxX * 0.5, h * 0.17],
        [w * 0.74 + parallaxX * 0.5, h * 0.40],
        [w * 0.90 + parallaxX * 0.4, h * 0.22],
        [w, h * 0.38],
        [w, h * 0.65],
        [0, h * 0.65]
      ],
      "rgba(15, 42, 74, 0.14)",
      null
    );

    // Twin brand peaks
    const leftPeak = [
      [w * 0.06 + parallaxX, h * 0.60],
      [w * 0.28 + parallaxX, h * 0.19],
      [w * 0.50 + parallaxX, h * 0.60]
    ];
    drawPoly(leftPeak, cfg.peakLeft, "#0F2A4A", 1.5);
    drawPoly(
      [
        [w * 0.28 + parallaxX, h * 0.19],
        [w * 0.355 + parallaxX, h * 0.33],
        [w * 0.29 + parallaxX, h * 0.30],
        [w * 0.25 + parallaxX, h * 0.34],
        [w * 0.21 + parallaxX, h * 0.32]
      ],
      "#F4F6F8",
      null
    );

    const rightPeak = [
      [w * 0.44 + parallaxX, h * 0.60],
      [w * 0.69 + parallaxX, h * 0.22],
      [w * 0.94 + parallaxX, h * 0.60]
    ];
    drawPoly(rightPeak, cfg.peakRight, "#0F2A4A", 1.5);
    drawPoly(
      [
        [w * 0.69 + parallaxX, h * 0.22],
        [w * 0.76 + parallaxX, h * 0.34],
        [w * 0.70 + parallaxX, h * 0.31],
        [w * 0.65 + parallaxX, h * 0.35],
        [w * 0.62 + parallaxX, h * 0.33]
      ],
      "#E8F4EE",
      null
    );
  }

  function drawBox(cx, cy, cz, sx, sy, sz, faces, w, h) {
    const hx = sx / 2;
    const hz = sz / 2;
    const corners = [
      [cx - hx, cy, cz - hz],
      [cx + hx, cy, cz - hz],
      [cx + hx, cy, cz + hz],
      [cx - hx, cy, cz + hz],
      [cx - hx, cy + sy, cz - hz],
      [cx + hx, cy + sy, cz - hz],
      [cx + hx, cy + sy, cz + hz],
      [cx - hx, cy + sy, cz + hz]
    ].map((pt) => project(pt, w, h));

    const quads = [
      { idx: [4, 5, 6, 7], color: faces.top },
      { idx: [0, 1, 5, 4], color: faces.back },
      { idx: [1, 2, 6, 5], color: faces.right },
      { idx: [2, 3, 7, 6], color: faces.front },
      { idx: [3, 0, 4, 7], color: faces.left }
    ];

    quads.sort((a, b) => {
      const za = a.idx.reduce((acc, i) => acc + corners[i][2], 0) / 4;
      const zb = b.idx.reduce((acc, i) => acc + corners[i][2], 0) / 4;
      return zb - za;
    });

    for (const q of quads) {
      drawPoly(q.idx.map((i) => corners[i]), q.color, "#0F2A4A", 1.3);
    }
  }

  function drawLotScene(w, h, cfg) {
    // Ground base slab
    drawBox(
      0,
      -0.32,
      0,
      3.9,
      0.24,
      2.9,
      {
        top: cfg.lotFill,
        front: "#0F2A4A",
        back: "#0F2A4A",
        left: "#1E6B45",
        right: "#1E6B45"
      },
      w,
      h
    );

    // Lawn mowing stripes in lawn mode
    if (currentMode === "lawn") {
      for (let i = -3; i <= 1; i += 2) {
        const stripe = [
          [-1.7, -0.075, i * 0.35],
          [-0.2, -0.075, i * 0.35],
          [-0.2, -0.075, (i + 1) * 0.35],
          [-1.7, -0.075, (i + 1) * 0.35]
        ].map((p) => project(p, w, h));
        drawPoly(stripe, "#9EDDBB", null);
      }
    }

    // Driveway apron & concrete pad
    const driveway = [
      [0.15, -0.072, -0.1],
      [1.35, -0.072, -0.1],
      [1.35, -0.072, 1.35],
      [0.15, -0.072, 1.35]
    ].map((p) => project(p, w, h));
    drawPoly(driveway, cfg.drivewayFill, "#0F2A4A", 1.3);

    // Shoveled/washed center strip indicator
    if (currentMode === "snow" || currentMode === "wash") {
      const stripColor = currentMode === "snow" ? "#E8F4EE" : "#6FD49E";
      const strip = [
        [0.32, -0.068, 0.05],
        [1.18, -0.068, 0.05],
        [1.18, -0.068, 1.32],
        [0.32, -0.068, 1.32]
      ].map((p) => project(p, w, h));
      drawPoly(strip, stripColor, "#1E6B45", 1.1);
    }

    // Sidewalk along street edge
    const sidewalk = [
      [-1.92, -0.072, 1.05],
      [1.92, -0.072, 1.05],
      [1.92, -0.072, 1.35],
      [-1.92, -0.072, 1.35]
    ].map((p) => project(p, w, h));
    drawPoly(sidewalk, "#FFFFFF", "#0F2A4A", 1.2);

    // Main residential house body
    drawBox(
      -0.45,
      -0.08,
      -0.55,
      1.65,
      0.85,
      1.2,
      {
        top: "#E8F4EE",
        front: "#FFFFFF",
        back: "#DCE6EE",
        left: "#E9EFF4",
        right: "#D4E1EA"
      },
      w,
      h
    );

    // Garage wing
    drawBox(
      0.75,
      -0.08,
      -0.55,
      1.1,
      0.68,
      1.05,
      {
        top: "#E8F4EE",
        front: "#FFFFFF",
        back: "#DCE6EE",
        left: "#E9EFF4",
        right: "#D4E1EA"
      },
      w,
      h
    );

    // Garage door
    const gDoor = [
      [0.38, -0.07, -0.02],
      [1.12, -0.07, -0.02],
      [1.12, 0.42, -0.02],
      [0.38, 0.42, -0.02]
    ].map((p) => project(p, w, h));
    drawPoly(gDoor, "#E8F4EE", "#0F2A4A", 1.3);

    // Pitched roofs (Navy/Pine print-shop roofs)
    const apexL = project([-1.28, 1.15, -0.55], w, h);
    const apexR = project([0.38, 1.15, -0.55], w, h);
    const fl = project([-1.32, 0.77, 0.08], w, h);
    const fr = project([0.4, 0.77, 0.08], w, h);
    const bl = project([-1.32, 0.77, -1.18], w, h);
    const br = project([0.4, 0.77, -1.18], w, h);
    const roofFrontFill = currentMode === "snow" ? "#F4F6F8" : "#0F2A4A";
    drawPoly([bl, br, apexR, apexL], "#1E6B45", "#0F2A4A", 1.3);
    drawPoly([fl, fr, apexR, apexL], roofFrontFill, "#0F2A4A", 1.4);

    // Two curb trash bins for wash/bins highlight
    drawBox(
      1.56,
      -0.07,
      0.72,
      0.22,
      0.34,
      0.22,
      { top: "#0F2A4A", front: "#1E6B45", back: "#1E6B45", left: "#1E6B45", right: "#144E32" },
      w,
      h
    );
    drawBox(
      1.56,
      -0.07,
      0.38,
      0.22,
      0.34,
      0.22,
      { top: "#0F2A4A", front: "#1E6B45", back: "#1E6B45", left: "#1E6B45", right: "#144E32" },
      w,
      h
    );
  }

  function drawParticles(w, h, cfg) {
    if (cfg.particleType === "sun") {
      ctx.save();
      ctx.fillStyle = "rgba(111, 212, 158, 0.35)";
      ctx.beginPath();
      ctx.arc(w * 0.14, h * 0.18, 22 + Math.sin(time * 2) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1E6B45";
      ctx.beginPath();
      ctx.arc(w * 0.14, h * 0.18, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.save();
    for (const p of particles) {
      const px = ((p.x + time * 0.03 * p.speed) % 1) * w;
      const py = ((p.y + time * 0.16 * p.speed) % 1) * h;
      if (cfg.particleType === "snow") {
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.strokeStyle = "rgba(15, 42, 74, 0.25)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(30, 107, 69, 0.45)";
        ctx.beginPath();
        ctx.arc(px, py, p.r * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function renderFrame(dt = 0) {
    const { w, h } = resizeCanvas();
    const cfg = MODES[currentMode] || MODES.snow;

    yaw += (targetYaw - yaw) * 0.14;
    pitch += (targetPitch - pitch) * 0.14;
    if (!reducedMotion) {
      time += dt;
    }

    drawBackdropPeaks(w, h, cfg);
    drawLotScene(w, h, cfg);
    drawParticles(w, h, cfg);
    stage.classList.add("is-canvas-active");
  }

  function setMode(nextMode) {
    if (!MODES[nextMode]) return;
    currentMode = nextMode;
    for (const btn of modeButtons) {
      const active = btn.getAttribute("data-peaks-mode") === nextMode;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    if (captionTitle) captionTitle.textContent = MODES[nextMode].label;
    if (captionRate) captionRate.textContent = MODES[nextMode].rate;
    renderFrame(0);
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      setMode(btn.getAttribute("data-peaks-mode"));
    });
  });

  stage.addEventListener("pointerdown", (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    if (stage.setPointerCapture) {
      try {
        stage.setPointerCapture(e.pointerId);
      } catch (_) {}
    }
  });

  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    targetYaw = Math.max(-0.85, Math.min(0.45, targetYaw + dx * 0.008));
    targetPitch = Math.max(0.22, Math.min(0.72, targetPitch + dy * 0.006));
    if (reducedMotion) renderFrame(0);
  });

  const endDrag = () => {
    dragging = false;
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  stage.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") {
      targetYaw = Math.max(-0.85, targetYaw - 0.08);
      if (reducedMotion) renderFrame(0);
    } else if (e.key === "ArrowRight") {
      targetYaw = Math.min(0.45, targetYaw + 0.08);
      if (reducedMotion) renderFrame(0);
    } else if (e.key === "ArrowUp") {
      targetPitch = Math.min(0.72, targetPitch + 0.05);
      if (reducedMotion) renderFrame(0);
    } else if (e.key === "ArrowDown") {
      targetPitch = Math.max(0.22, targetPitch - 0.05);
      if (reducedMotion) renderFrame(0);
    }
  });

  let lastTs = 0;
  function tick(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    renderFrame(dt);
    rafId = window.requestAnimationFrame(tick);
  }

  function startVisualizer() {
    setMode("snow");
    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(startVisualizer, { timeout: 300 });
  } else {
    window.setTimeout(startVisualizer, 0);
  }

  window.addEventListener("beforeunload", () => {
    if (rafId) window.cancelAnimationFrame(rafId);
  });
})();
