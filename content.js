// Prevent double-injection (important when executeScript runs multiple times)
if (!window.__ATA_LOADED__) {
  window.__ATA_LOADED__ = true;

  let selectMode = false;
  let overlayEl = null;
  let lastTargetImg = null;

  function ensureOverlay() {
    if (overlayEl) return overlayEl;

    overlayEl = document.createElement("div");
    overlayEl.style.cssText = `
      position: fixed;
      right: 16px;
      bottom: 16px;
      width: 360px;
      max-width: calc(100vw - 32px);
      max-height: 55vh;
      overflow: auto;
      z-index: 2147483647;
      font: 13px/1.35 system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #111;
      color: #fff;
      border: 1px solid rgba(255,255,255,0.15);
      border-radius: 12px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.35);
      padding: 12px;
    `;
    overlayEl.innerHTML = `
      <div style="display:flex; gap:8px; align-items:center; justify-content:space-between;">
        <strong>Alt Text Assistant</strong>
        <button id="ata-close" style="background:#222;color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:8px;padding:4px 8px;cursor:pointer;">✕</button>
      </div>
      <div id="ata-status" style="margin-top:8px; opacity:0.9;"></div>
      <div id="ata-body" style="margin-top:10px;"></div>
    `;
    document.documentElement.appendChild(overlayEl);

    overlayEl.querySelector("#ata-close").addEventListener("click", () => {
      overlayEl.remove();
      overlayEl = null;
    });

    return overlayEl;
  }

  function setStatus(text) {
    const el = ensureOverlay().querySelector("#ata-status");
    el.textContent = text || "";
  }

  function setBody(html) {
    ensureOverlay().querySelector("#ata-body").innerHTML = html || "";
  }

  function highlight(img) {
    if (lastTargetImg && lastTargetImg.style) lastTargetImg.style.outline = "";
    lastTargetImg = img;
    if (img && img.style) img.style.outline = "3px solid #7dd3fc";
  }

  function getNearbyText(el, maxLen = 300) {
    const fig = el.closest?.("figure");
    const cap = fig?.querySelector?.("figcaption")?.innerText?.trim?.();
    if (cap) return cap.slice(0, maxLen);

    const aria = el.getAttribute?.("aria-label") || el.getAttribute?.("title");
    if (aria) return aria.trim().slice(0, maxLen);

    const parentText = el.parentElement?.innerText?.trim?.();
    if (parentText) return parentText.slice(0, maxLen);

    return "";
  }

  function speak(text) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(u);
  }

  async function copy(text) {
    await navigator.clipboard.writeText(text);
  }

  function renderResult(result) {
    const alt = result.alt ?? "";
    const longDesc = result.long_description ?? "";
    const decorative = !!result.decorative;
    const autoSpeak = !!result?._meta?.autoSpeak;

    setStatus(selectMode ? "Pick mode ON — click an image" : "Done");
    setBody(`
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <div style="opacity:0.8; margin-bottom:4px;">Short alt text</div>
          <textarea readonly style="width:100%; min-height:60px; resize:vertical; border-radius:10px; border:1px solid rgba(255,255,255,0.2); background:#0b0b0b; color:#fff; padding:8px;">${escapeHtml(alt)}</textarea>
          <div style="display:flex; gap:8px; margin-top:6px; flex-wrap:wrap;">
            <button data-act="copyAlt">Copy alt</button>
            <button data-act="speakAlt">Speak alt</button>
            <button data-act="insertAlt">Insert alt into page</button>
          </div>
        </div>

        <div>
          <div style="opacity:0.8; margin-bottom:4px;">Long description</div>
          <textarea readonly style="width:100%; min-height:80px; resize:vertical; border-radius:10px; border:1px solid rgba(255,255,255,0.2); background:#0b0b0b; color:#fff; padding:8px;">${escapeHtml(longDesc)}</textarea>
          <div style="display:flex; gap:8px; margin-top:6px; flex-wrap:wrap;">
            <button data-act="copyLong">Copy long</button>
            <button data-act="speakLong">Speak long</button>
          </div>
        </div>

        <div style="opacity:0.9;">
          <strong>Decorative?</strong> ${decorative ? "Yes → recommend alt=&quot;&quot;" : "No"}
          ${result.confidence != null ? `<div style="opacity:0.8;">Confidence: ${result.confidence}</div>` : ""}
          ${Array.isArray(result.notes) && result.notes.length ? `<div style="opacity:0.8; margin-top:6px;">Notes: ${result.notes.map(escapeHtml).join("; ")}</div>` : ""}
        </div>

        <div style="opacity:0.7;">
          Tip: Right-click an image → “Generate alt text + description”.
        </div>
      </div>
    `);

    ensureOverlay().querySelectorAll("button[data-act]").forEach(btn => {
      btn.style.cssText = `
        background:#222;color:#fff;border:1px solid rgba(255,255,255,0.2);
        border-radius:10px;padding:6px 10px;cursor:pointer;
      `;
    });

    ensureOverlay().querySelectorAll("button[data-act]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const act = btn.getAttribute("data-act");
        try {
          if (act === "copyAlt") await copy(alt);
          if (act === "copyLong") await copy(longDesc);
          if (act === "speakAlt") speak(alt || "Alt text is empty.");
          if (act === "speakLong") speak(longDesc || "Long description is empty.");
          if (act === "insertAlt") {
            if (!lastTargetImg || !lastTargetImg.setAttribute) return;
            if (decorative) lastTargetImg.setAttribute("alt", "");
            else lastTargetImg.setAttribute("alt", alt);
          }
          setStatus("✅ Done");
        } catch (e) {
          setStatus(`⚠️ ${e.message || e}`);
        }
      });
    });

    if (autoSpeak) {
      speak(alt || longDesc || "Done.");
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function setSelectMode(on) {
    selectMode = on;
    document.documentElement.style.cursor = selectMode ? "crosshair" : "";
    setStatus(selectMode ? "Pick mode ON — click an image" : "Pick mode OFF");
    if (selectMode) ensureOverlay();
  }

  function findImageFromEventTarget(target) {
    const img = target?.closest?.("img");
    if (img?.currentSrc || img?.src) return img;

    // Optional: background-image support
    const el = target?.closest?.("*");
    if (!el) return null;
    const bg = getComputedStyle(el).backgroundImage;
    if (bg && bg.startsWith("url(")) {
      const url = bg.slice(4, -1).replaceAll('"', "");
      return { _bgEl: el, _bgUrl: url };
    }
    return null;
  }

  async function handlePickClick(e) {
    if (!selectMode) return;

    const found = findImageFromEventTarget(e.target);
    if (!found) return;

    e.preventDefault();
    e.stopPropagation();

    let imageUrl;
    let ctx = {
      pageTitle: document.title,
      pageUrl: location.href
    };

    if (found.tagName === "IMG") {
      const img = found;
      highlight(img);
      imageUrl = img.currentSrc || img.src;

      const a = img.closest("a");
      ctx.existingAlt = img.getAttribute("alt") || "";
      ctx.isLink = !!a;
      ctx.linkUrl = a?.href || "";
      ctx.nearbyText = getNearbyText(img);
      try {
        ctx.fileNameHint = (new URL(imageUrl, location.href)).pathname.split("/").pop();
      } catch {
        ctx.fileNameHint = "";
      }
      ctx.imageWidth = img.width;
      ctx.imageHeight = img.height;
    } else {
      highlight(found._bgEl);
      imageUrl = found._bgUrl;
      ctx.nearbyText = getNearbyText(found._bgEl);
      try {
        ctx.fileNameHint = (new URL(imageUrl, location.href)).pathname.split("/").pop();
      } catch {
        ctx.fileNameHint = "";
      }
    }

    setStatus("⏳ Analyzing image…");
    setBody(`<div style="opacity:0.85;">Sending to OpenAI…</div>`);

    chrome.runtime.sendMessage({
      type: "ANALYZE_IMAGE",
      payload: { imageUrl, ctx }
    });
  }

  // Capture clicks before the page consumes them
  document.addEventListener("click", handlePickClick, true);

  // Messages from background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "TOGGLE_SELECT_MODE") {
      setSelectMode(!selectMode);
    }
    if (msg.type === "SHOW_LOADING") {
      setSelectMode(false);
      setStatus("⏳ Analyzing image…");
      ensureOverlay();
    }
    if (msg.type === "ANALYSIS_RESULT") {
      setSelectMode(false);
      renderResult(msg.result);
    }
    if (msg.type === "ANALYSIS_ERROR") {
      setSelectMode(false);
      setStatus(`❌ ${msg.error || "Error"}`);
      setBody(`<div style="opacity:0.85;">Try again, or check your API key in Options.</div>`);
    }
  });
}
