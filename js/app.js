/* ═══════════════════════════════════════════════════════
   Sony XB33 — Scroll-Driven Animation
   Two video sequences: horizontal (121f) + deconstruct (121f)
   Total: 242 frames mapped to 900vh scroll container
═══════════════════════════════════════════════════════ */

(() => {
  "use strict";

  // ── Config ───────────────────────────────────────────
  const H_COUNT      = 121;
  const D_COUNT      = 121;
  const TOTAL        = H_COUNT + D_COUNT;   // 242
  const SCROLL_VH    = 500;                 // must match CSS #scroll-container height
  const IMAGE_SCALE  = 0.72;               // zoom-out: product visible with breathing room

  // ── State ────────────────────────────────────────────
  const hFrames  = new Array(H_COUNT).fill(null);
  const dFrames  = new Array(D_COUNT).fill(null);
  let hLoaded    = 0;
  let dLoaded    = 0;
  let currentFrame = 0;
  let bgColor    = "#f4f2ef";   // starts light (matches horizontal video white bg)
  let bgIsLight  = true;
  let rafPending = false;

  // ── DOM refs ──────────────────────────────────────────
  const loader      = document.getElementById("loader");
  const loaderBar   = document.getElementById("loader-bar");
  const loaderPct   = document.getElementById("loader-percent");
  const siteHeader  = document.getElementById("site-header");
  const hero        = document.getElementById("hero");
  const canvasWrap  = document.getElementById("canvas-wrap");
  const canvas      = document.getElementById("canvas");
  const ctx         = canvas.getContext("2d", { alpha: false });
  const darkOverlay = document.getElementById("dark-overlay");
  const scrollCont  = document.getElementById("scroll-container");
  const marquee1    = document.getElementById("marquee-1");

  // ══════════════════════════════════════════════════════
  // 1. CANVAS RESIZE
  // ══════════════════════════════════════════════════════
  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width  = window.innerWidth  * dpr;
    canvas.height = window.innerHeight * dpr;
    // Reset transform after resize (ctx.scale stacks)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (currentFrame >= 0) drawFrame(currentFrame);
  }
  window.addEventListener("resize", resizeCanvas, { passive: true });
  resizeCanvas();

  // ══════════════════════════════════════════════════════
  // 2. FRAME LOADER
  // ══════════════════════════════════════════════════════
  function padded(n) { return String(n).padStart(4, "0"); }

  function loadImage(src) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload  = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // Phase 1 = first INIT frames per video (shown in loader progress)
  const INIT = 10;
  const INIT_TOTAL = INIT * 2;

  function updateProgress() {
    // Progress bar reflects phase 1 only — so loader reaches 100% fast
    const phase1 = Math.min(hLoaded, INIT) + Math.min(dLoaded, INIT);
    const pct = Math.round((phase1 / INIT_TOTAL) * 100);
    loaderBar.style.width  = pct + "%";
    loaderPct.textContent  = pct + "%";
  }

  async function preloadFrames() {
    // Phase 1: 10 frames per video → loader reaches 100% and dismisses
    const p1 = [];
    for (let i = 1; i <= INIT; i++) {
      p1.push(loadImage(`public/frames/h/frame_${padded(i)}.webp`).then(img => {
        hFrames[i - 1] = img; hLoaded++; updateProgress();
      }));
    }
    for (let i = 1; i <= INIT; i++) {
      p1.push(loadImage(`public/frames/d/frame_${padded(i)}.webp`).then(img => {
        dFrames[i - 1] = img; dLoaded++; updateProgress();
      }));
    }
    await Promise.all(p1);
    if (hFrames[0]) drawFrameImg(hFrames[0]);

    // Dismiss loader immediately — remaining frames load silently in background
    onAllLoaded();

    // Phase 2: stream remaining frames in small batches without blocking UI
    const BATCH = 8;
    async function loadBatch(arr, prefix, from, to) {
      for (let start = from; start <= to; start += BATCH) {
        const end = Math.min(start + BATCH - 1, to);
        await Promise.all(
          Array.from({ length: end - start + 1 }, (_, k) => {
            const i = start + k;
            return loadImage(`public/frames/${prefix}/frame_${padded(i)}.webp`).then(img => {
              arr[i - 1] = img;
            });
          })
        );
      }
    }
    // Load h and d video remaining frames in parallel
    await Promise.all([
      loadBatch(hFrames, "h", INIT + 1, H_COUNT),
      loadBatch(dFrames, "d", INIT + 1, D_COUNT),
    ]);
  }

  // ══════════════════════════════════════════════════════
  // 3. CANVAS DRAW
  // ══════════════════════════════════════════════════════

  // Sample bg color from frame corners at 10% scale
  // Corners reflect background, not the centered product
  const bgSampleCanvas  = document.createElement("canvas");
  const bgSampleCtx     = bgSampleCanvas.getContext("2d");

  function sampleBgFromImg(img) {
    const scale = 0.12;
    const sw = Math.max(4, Math.round(img.naturalWidth  * scale));
    const sh = Math.max(4, Math.round(img.naturalHeight * scale));
    bgSampleCanvas.width  = sw;
    bgSampleCanvas.height = sh;
    bgSampleCtx.drawImage(img, 0, 0, sw, sh);

    // Sample 4 actual corner pixels (not averaged center)
    const corners = [
      bgSampleCtx.getImageData(1,      1,      1, 1).data,
      bgSampleCtx.getImageData(sw - 2, 1,      1, 1).data,
      bgSampleCtx.getImageData(1,      sh - 2, 1, 1).data,
      bgSampleCtx.getImageData(sw - 2, sh - 2, 1, 1).data,
    ];
    let r = 0, g = 0, b = 0;
    corners.forEach(d => { r += d[0]; g += d[1]; b += d[2]; });
    r = Math.round(r / 4); g = Math.round(g / 4); b = Math.round(b / 4);

    const newColor = `rgb(${r},${g},${b})`;
    const wasLight = bgIsLight;
    bgIsLight = ((r + g + b) / 3) > 130;

    if (newColor !== bgColor) {
      bgColor = newColor;
      document.body.style.background = bgColor;
      // Toggle theme class so scroll-section text adapts
      document.documentElement.classList.toggle("theme-light", bgIsLight);
      document.documentElement.classList.toggle("theme-dark",  !bgIsLight);
      // Bottom fade color adapts
      document.querySelector(".canvas-bottom-fade").style.background =
        bgIsLight ? `linear-gradient(to bottom, transparent, rgb(${r},${g},${b}))`
                  : "linear-gradient(to bottom, transparent, #0c0c0c)";
    }
  }

  function drawFrameImg(img) {
    if (!img) return;
    const dpr = window.devicePixelRatio || 1;
    const cw  = canvas.width  / dpr;
    const ch  = canvas.height / dpr;
    const iw  = img.naturalWidth;
    const ih  = img.naturalHeight;
    const imgRatio    = iw / ih;
    const canvasRatio = cw / ch;

    // Padded cover: fits to the larger dimension then scales back
    let dw, dh;
    if (imgRatio > canvasRatio) {
      // Image wider — constrain by canvas height
      dh = ch * IMAGE_SCALE;
      dw = dh * imgRatio;
    } else {
      // Image taller — constrain by canvas width
      dw = cw * IMAGE_SCALE;
      dh = dw / imgRatio;
    }
    const dx = (cw - dw) / 2;
    const dy = (ch - dh) / 2;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  function drawFrame(globalIdx) {
    let img;
    if (globalIdx < H_COUNT) {
      // Walk back to nearest loaded frame if this one isn't ready yet
      for (let i = globalIdx; i >= 0; i--) {
        if (hFrames[i]) { img = hFrames[i]; break; }
      }
    } else {
      const di = Math.min(globalIdx - H_COUNT, D_COUNT - 1);
      for (let i = di; i >= 0; i--) {
        if (dFrames[i]) { img = dFrames[i]; break; }
      }
      // Ultimate fallback: last horizontal frame
      if (!img) {
        for (let i = H_COUNT - 1; i >= 0; i--) {
          if (hFrames[i]) { img = hFrames[i]; break; }
        }
      }
    }
    if (!img) return;
    sampleBgFromImg(img);
    drawFrameImg(img);
  }

  // ══════════════════════════════════════════════════════
  // 4. POST-LOAD INIT
  // ══════════════════════════════════════════════════════
  function onAllLoaded() {
    // FIX 1: Show canvas immediately — no circle-wipe blank gap
    canvasWrap.style.clipPath   = "none";
    canvasWrap.style.transition = "none";

    // Sample first frame for initial theme
    if (hFrames[0]) sampleBgFromImg(hFrames[0]);

    // Fade out loader
    gsap.to(loader, {
      opacity: 0, duration: 0.8, ease: "power2.out",
      onComplete() {
        loader.style.display = "none";
        revealHero();
        initLenis();
        initScrollAnimations();
        initPostScrollReveal();
      }
    });
  }

  // ══════════════════════════════════════════════════════
  // 5. HERO REVEAL
  // ══════════════════════════════════════════════════════
  function revealHero() {
    // Nav stays HIDDEN — only appears after scroll section (Fix 3)
    const words = hero.querySelectorAll(".word");
    gsap.to(words, {
      y: 0, opacity: 1, stagger: 0.12, duration: 1.1, ease: "power4.out", delay: 0.1
    });
    gsap.to(hero.querySelector(".hero-tagline"), {
      y: 0, opacity: 1, duration: 0.9, ease: "power3.out", delay: 0.55
    });
    gsap.to(hero.querySelector(".scroll-indicator"), {
      opacity: 1, duration: 0.7, ease: "power2.out", delay: 0.9
    });
  }

  // ══════════════════════════════════════════════════════
  // 6. LENIS
  // ══════════════════════════════════════════════════════
  function initLenis() {
    const lenis = new Lenis({
      duration: 1.3,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  // ══════════════════════════════════════════════════════
  // 7b. PIECEWISE FRAME MAPPING — hold zones
  // ══════════════════════════════════════════════════════
  // Divides scroll into N equal segments. Each segment has:
  //   - TRANS (40%) : video advances through this segment's frames
  //   - HOLD  (60%) : video freezes — content is locked in and readable
  // This means the user naturally dwells on each heading without precise stopping.
  function getFrameForProgress(p) {
    const N    = 5;       // one segment per content item
    const SEG  = 1 / N;   // 0.2 — each segment's scroll width
    const TRANS = 0.4;    // 40% of segment = animation; 60% = hold

    const framesPerGroup = TOTAL / N;           // ~48.4 frames per segment

    const segIdx   = Math.min(Math.floor(p / SEG), N - 1);
    const segStart = segIdx * SEG;
    const posInSeg = (p - segStart) / SEG;      // normalised 0→1 within segment

    const groupStart = Math.round(segIdx * framesPerGroup);
    const groupEnd   = Math.min(Math.round((segIdx + 1) * framesPerGroup) - 1, TOTAL - 1);

    if (posInSeg < TRANS) {
      // Transition: video advances linearly through this segment's frames
      return Math.round(groupStart + (posInSeg / TRANS) * (groupEnd - groupStart));
    } else {
      // Hold: video frozen at this segment's end frame
      return groupEnd;
    }
  }

  // ══════════════════════════════════════════════════════
  // 8. SCROLL ANIMATIONS
  // ══════════════════════════════════════════════════════
  function initScrollAnimations() {
    gsap.registerPlugin(ScrollTrigger);

    // ── A: Hero fade on scroll + frame binding ─────────
    ScrollTrigger.create({
      trigger: scrollCont,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate(self) {
        const p = self.progress;

        // Hero fades as scroll begins (Fix 1 — no blank gap)
        const heroOpacity = Math.max(0, 1 - p * 20);
        hero.style.opacity = heroOpacity.toString();

        // Nav: keep hidden during scroll section
        // (shown by IntersectionObserver when post-scroll sections hit)

        // ── Frame binding (piecewise — hold zones keep video frozen) ──
        const frameIdx = getFrameForProgress(p);
        if (frameIdx !== currentFrame) {
          currentFrame = frameIdx;
          if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(() => {
              drawFrame(currentFrame);
              rafPending = false;
            });
          }
        }

        // FIX 5: NO dark overlay — removed entirely
        // Background transitions naturally via canvas bg sampling

        // ── Marquee visibility (mid-scroll range) ──────
        const mShow = 0.35, mHide = 0.92, mFade = 0.06;
        let mOpacity = 0;
        if (p > mShow && p < mShow + mFade)         mOpacity = (p - mShow) / mFade;
        else if (p >= mShow + mFade && p <= mHide - mFade) mOpacity = 1;
        else if (p > mHide - mFade && p < mHide)    mOpacity = 1 - (p - (mHide - mFade)) / mFade;
        marquee1.style.opacity = mOpacity.toString();
      }
    });

    // ── B: Marquee scroll-driven x-translation ─────────
    gsap.to(marquee1.querySelector(".marquee-text"), {
      xPercent: -28,
      ease: "none",
      scrollTrigger: {
        trigger: scrollCont,
        start: "top top",
        end: "bottom bottom",
        scrub: true,
      }
    });

    // ── C: Text overlay sections ──────────────────────
    const sections = document.querySelectorAll(".scroll-section");

    sections.forEach(sec => {
      const enterPct = parseFloat(sec.dataset.enter) / 100;
      const leavePct = parseFloat(sec.dataset.leave) / 100;
      const midPct   = (enterPct + leavePct) / 2;
      const type     = sec.dataset.animation;

      // CORRECT positioning within the 900vh container
      sec.style.top       = `${midPct * SCROLL_VH}vh`;
      sec.style.transform = "translateY(-50%)";
      sec.style.height    = "100vh";
      sec.style.position  = "absolute";
      sec.style.width     = "100%";

      // Build entrance timeline (animates children, not the section)
      const children = sec.querySelectorAll(
        ".section-label, .section-heading, .section-body, .stat"
      );
      const tl = gsap.timeline({ paused: true });
      switch (type) {
        case "fade-up":
          tl.from(children, { y: 40, opacity: 0, stagger: 0.06, duration: 0.35, ease: "power3.out" });
          break;
        case "slide-left":
          tl.from(children, { x: -60, opacity: 0, stagger: 0.06, duration: 0.35, ease: "power3.out" });
          break;
        case "slide-right":
          tl.from(children, { x: 60, opacity: 0, stagger: 0.06, duration: 0.35, ease: "power3.out" });
          break;
        case "rotate-in":
          tl.from(children, { y: 35, rotation: 1.5, opacity: 0, stagger: 0.06, duration: 0.35, ease: "power3.out" });
          break;
        case "stagger-up":
          tl.from(children, { y: 50, opacity: 0, stagger: 0.08, duration: 0.4, ease: "power3.out" });
          break;
        default:
          tl.from(children, { y: 35, opacity: 0, stagger: 0.06, duration: 0.35, ease: "power3.out" });
      }

      // Check if this is the stats section (has stat-number elements)
      const isStatsSection = !!sec.querySelector(".stat-number");

      // Visibility controller
      ScrollTrigger.create({
        trigger: scrollCont,
        start: "top top",
        end: "bottom bottom",
        scrub: false,
        onUpdate(self) {
          const p = self.progress;
          const fadePad = 0.025;

          if (p >= enterPct && p <= leavePct) {
            sec.style.opacity        = "1";
            sec.style.pointerEvents  = "auto";
            sec.style.transform      = "translateY(-50%)";
            if (tl.progress() < 0.05) tl.play();
            // Fire counters when stats section first enters
            if (isStatsSection && !countersFired) {
              countersFired = true;
              fireCounters();
            }
          } else if (p > leavePct && p < leavePct + fadePad) {
            // Fade out + scroll upward
            const t = (p - leavePct) / fadePad;
            sec.style.opacity        = String(Math.max(0, 1 - t));
            sec.style.transform      = `translateY(calc(-50% - ${t * 60}px))`;
            sec.style.pointerEvents  = "none";
          } else if (p < enterPct - fadePad || p > leavePct + fadePad) {
            sec.style.opacity        = "0";
            sec.style.pointerEvents  = "none";
            if (p < enterPct) {
              sec.style.transform = "translateY(-50%)";  // reset for clean re-entry
              tl.progress(0).pause();
              // Reset counters so they replay if user scrolls back
              if (isStatsSection && countersFired) {
                countersFired = false;
                resetCounters();
              }
            }
          }
        }
      });
    });

  }

  // ── D: Counter animations (triggered by section visibility, not ScrollTrigger position)
  let countersFired = false;
  function fireCounters() {
    document.querySelectorAll(".stat-number").forEach(el => {
      const target = parseFloat(el.dataset.value);
      gsap.fromTo(el,
        { textContent: 0 },
        {
          textContent: target,
          duration: 2.2,
          ease: "power1.out",
          snap: { textContent: 1 },
          onUpdate() { el.textContent = Math.round(parseFloat(el.textContent)); }
        }
      );
    });
  }
  function resetCounters() {
    document.querySelectorAll(".stat-number").forEach(el => {
      el.textContent = "0";
    });
  }

  // ══════════════════════════════════════════════════════
  // 9. POST-SCROLL REVEALS + SCROLL SNAP (Fix 8)
  // ══════════════════════════════════════════════════════
  function initPostScrollReveal() {
    // Staggered reveal on intersection
    const revealEls = document.querySelectorAll(
      ".ps-feature-text > *, .ps-specs-header > *, .spec-item, .cta-content > *"
    );
    revealEls.forEach((el, i) => {
      el.style.opacity   = "0";
      el.style.transform = "translateY(36px)";
      el.style.transition = `opacity 0.85s cubic-bezier(0.16,1,0.3,1) ${i * 0.04}s,
                              transform 0.85s cubic-bezier(0.16,1,0.3,1) ${i * 0.04}s`;
    });

    // Reset stagger delays to be per-section (not global index)
    document.querySelectorAll(".ps-feature-text, .ps-specs-header, .ps-specs-grid, .cta-content").forEach(group => {
      const els = group.querySelectorAll(":scope > *");
      els.forEach((el, i) => {
        el.style.transition = `opacity 0.85s cubic-bezier(0.16,1,0.3,1) ${i * 0.07}s,
                                transform 0.85s cubic-bezier(0.16,1,0.3,1) ${i * 0.07}s`;
      });
    });

    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.style.opacity   = "1";
          entry.target.style.transform = "translateY(0)";
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });

    revealEls.forEach(el => io.observe(el));

    // Subtle parallax on feature images
    const featureImgWrappers = document.querySelectorAll(".ps-img-wrap img");
    let ticking = false;
    window.addEventListener("scroll", () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          featureImgWrappers.forEach(img => {
            const rect = img.closest(".ps-feature-image").getBoundingClientRect();
            const offset = (rect.top + rect.height / 2 - window.innerHeight / 2) * 0.07;
            img.style.transform = `translateY(${offset}px)`;
          });
          ticking = false;
        });
        ticking = true;
      }
    }, { passive: true });
  }

  // ── Color dot selector ────────────────────────────────
  document.querySelectorAll(".color-dot").forEach(dot => {
    dot.addEventListener("click", () => {
      document.querySelectorAll(".color-dot").forEach(d => d.classList.remove("active"));
      dot.classList.add("active");
    });
  });

  // ── START ─────────────────────────────────────────────
  preloadFrames();

})();
