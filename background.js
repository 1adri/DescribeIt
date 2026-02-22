const DEFAULTS = {
  apiKey: "",
  model: "gpt-4.1-mini",
  detail: "auto",          // "low" | "high" | "auto"
  maxAltChars: 125,
  includeContext: true,
  autoSpeak: false
};

const MENU_ID = "alt_text_assistant_describe_image";
const cache = new Map(); // in-memory cache (service worker lifetime)

// ---------- storage helpers ----------
async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULTS);
  return { ...DEFAULTS, ...stored };
}

async function setLatestResult(result) {
  await chrome.storage.local.set({ latestResult: result, latestResultAt: Date.now() });
}

// ---------- content script injection ----------
async function ensureContentScript(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  } catch (_) {
    // ignore (e.g., restricted pages)
  }
}

async function sendToTab(tabId, msg) {
  try {
    await chrome.tabs.sendMessage(tabId, msg);
  } catch (_) {
    // if tab has no content script yet, inject and retry once
    await ensureContentScript(tabId);
    await chrome.tabs.sendMessage(tabId, msg);
  }
}

// ---------- optional host permissions ----------
async function ensureHostPermissionFor(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return true;
    const originPattern = `${u.origin}/*`;
    const has = await chrome.permissions.contains({ origins: [originPattern] });
    if (has) return true;
    return await chrome.permissions.request({ origins: [originPattern] });
  } catch {
    return false;
  }
}

// ---------- image helpers ----------
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function downscaleIfNeeded(blob, maxDim = 1400, jpegQuality = 0.86) {
  // Optional cost control: shrink huge images before sending (faster + cheaper).
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1) return blob;

    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, w, h);

    return await canvas.convertToBlob({ type: "image/jpeg", quality: jpegQuality });
  } catch {
    return blob; // if anything fails, keep original
  }
}

async function fetchImageAsDataUrl(imageUrl) {
  // data: URLs are already usable
  if (imageUrl.startsWith("data:image/")) return imageUrl;

  // Try to fetch bytes (may require optional host permission)
  const ok = await ensureHostPermissionFor(imageUrl);
  if (!ok) return null;

  const resp = await fetch(imageUrl, { credentials: "include" });
  if (!resp.ok) return null;

  let blob = await resp.blob();
  blob = await downscaleIfNeeded(blob);

  const buf = await blob.arrayBuffer();
  const base64 = arrayBufferToBase64(buf);
  const mime = blob.type || "image/jpeg";
  return `data:${mime};base64,${base64}`;
}

// ---------- OpenAI call ----------
function buildSchema(maxAltChars) {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      alt: {
        type: "string",
        description: `Concise alt text (max ${maxAltChars} chars), no 'image of', focus on purpose/context.`
      },
      long_description: {
        type: "string",
        description: "1–3 sentences. Include key visible text if present. Mention context if relevant."
      },
      decorative: {
        type: "boolean",
        description: "True if the image is purely decorative and conveys no content/function."
      },
      confidence: {
        type: "number",
        minimum: 0,
        maximum: 1
      },
      notes: {
        type: "array",
        items: { type: "string" },
        description: "Optional warnings/notes (e.g., 'might contain text I can't read')."
      }
    },
    required: ["alt", "long_description", "decorative", "confidence", "notes"]
  };
}

function buildPrompt(ctx, maxAltChars) {
  const {
    pageTitle,
    pageUrl,
    existingAlt,
    isLink,
    linkUrl,
    nearbyText,
    fileNameHint,
    imageWidth,
    imageHeight
  } = ctx || {};

  return [
    "You generate accessible alt text and a long description for the selected image.",
    "",
    "Rules for `alt`:",
    `- Max ${maxAltChars} characters (hard limit).`,
    "- Do NOT start with 'image of', 'picture of', etc.",
    "- If the image functions as a link/button, describe the function/target (not just appearance).",
    "- If the image is purely decorative, set `decorative=true` and set `alt` to an empty string.",
    "- If there is important visible text in the image, include it (or the gist).",
    "",
    "Return ONLY JSON that matches the schema.\n\nAlways include ALL fields required by the schema (including `confidence` as a number 0-1 and `notes` as an array; use an empty array if no notes).",
    "",
    "Context:",
    pageTitle ? `- Page title: ${pageTitle}` : null,
    pageUrl ? `- Page URL: ${pageUrl}` : null,
    typeof existingAlt === "string" ? `- Existing alt: ${existingAlt || "(empty)"}` : null,
    isLink ? `- Image is inside a link. Link URL: ${linkUrl || "(unknown)"}` : null,
    nearbyText ? `- Nearby text/caption: ${nearbyText}` : null,
    fileNameHint ? `- Filename hint: ${fileNameHint}` : null,
    imageWidth && imageHeight ? `- Rendered size: ${imageWidth}x${imageHeight}` : null
  ].filter(Boolean).join("\n");
}

function extractOutputText(respJson) {
  // The Responses API often includes `output_text`; fall back to scanning `output`.
  if (typeof respJson?.output_text === "string" && respJson.output_text.length) return respJson.output_text;

  const out = respJson?.output;
  if (!Array.isArray(out)) return null;

  for (const item of out) {
    // message item with content array
    const content = item?.content;
    if (Array.isArray(content)) {
      for (const c of content) {
        if (typeof c?.text === "string" && c.text.length) return c.text;
        if (typeof c?.output_text === "string" && c.output_text.length) return c.output_text;
      }
    }
    // direct text
    if (typeof item?.text === "string" && item.text.length) return item.text;
  }
  return null;
}

async function callOpenAI({ apiKey, model, detail, maxAltChars, prompt, imageDataUrlOrUrl }) {
  const schema = buildSchema(maxAltChars);

  const body = {
    model,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: prompt },
          { type: "input_image", image_url: imageDataUrlOrUrl, detail }
        ]
      }
    ],
    text: {
      format: {
        type: "json_schema",
        name: "image_alt_text",
        strict: true,
        schema
      }
    }
  };

  const resp = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(json?.error?.message || `OpenAI error: ${resp.status}`);
  }

  const text = extractOutputText(json);
  if (!text) throw new Error("No text returned from Responses API.");
  return JSON.parse(text);
}

// ---------- orchestration ----------
async function analyzeAndReturn(tabId, payload) {
  const settings = await getSettings();
  if (!settings.apiKey) throw new Error("No API key set. Open Options and paste your OpenAI API key.");

  const cacheKey = `${payload.imageUrl}|${payload.ctx?.nearbyText || ""}`.slice(0, 400);
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  // Try to fetch bytes → data URL; if not possible, fall back to passing URL.
  let imageInput = await fetchImageAsDataUrl(payload.imageUrl);
  if (!imageInput) imageInput = payload.imageUrl;

  const prompt = buildPrompt(payload.ctx, settings.maxAltChars);

  const result = await callOpenAI({
    apiKey: settings.apiKey,
    model: settings.model,
    detail: settings.detail,
    maxAltChars: settings.maxAltChars,
    prompt,
    imageDataUrlOrUrl: imageInput
  });

  const finalResult = {
    ...result,
    _meta: {
      imageUrl: payload.imageUrl,
      pageUrl: payload.ctx?.pageUrl,
      ts: Date.now(),
      model: settings.model,
      detail: settings.detail,
      autoSpeak: !!settings.autoSpeak
    }
  };

  cache.set(cacheKey, finalResult);
  await setLatestResult(finalResult);

  return finalResult;
}

// ---------- events ----------
chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.sync.get(DEFAULTS);
  await chrome.storage.sync.set({ ...DEFAULTS, ...current });

  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Generate alt text + description",
    contexts: ["image"]
  });
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-select-mode") return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) return;
  await ensureContentScript(tab.id);
  await sendToTab(tab.id, { type: "TOGGLE_SELECT_MODE" });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) return;
  const imageUrl = info.srcUrl;
  if (!imageUrl) return;

  await ensureContentScript(tab.id);
  await sendToTab(tab.id, { type: "SHOW_LOADING", imageUrl });

  try {
    const ctx = { pageTitle: tab.title || "", pageUrl: tab.url || "" };
    const result = await analyzeAndReturn(tab.id, { imageUrl, ctx });
    await sendToTab(tab.id, { type: "ANALYSIS_RESULT", result });
  } catch (e) {
    await sendToTab(tab.id, { type: "ANALYSIS_ERROR", error: e.message || String(e) });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const tabId = sender?.tab?.id;
    if (!tabId) return;

    if (msg.type === "ANALYZE_IMAGE") {
      try {
        const result = await analyzeAndReturn(tabId, msg.payload);
        await sendToTab(tabId, { type: "ANALYSIS_RESULT", result });
        sendResponse({ ok: true });
      } catch (e) {
        await sendToTab(tabId, { type: "ANALYSIS_ERROR", error: e.message || String(e) });
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    }

    if (msg.type === "TOGGLE_SELECT_MODE") {
      await ensureContentScript(tabId);
      await sendToTab(tabId, { type: "TOGGLE_SELECT_MODE" });
      sendResponse({ ok: true });
    }
  })();

  return true; // keep message channel open for async
});
