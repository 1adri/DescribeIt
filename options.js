const DEFAULTS = {
  apiKey: "",
  model: "gpt-4.1-mini",
  detail: "auto",
  maxAltChars: 125,
  includeContext: true,
  autoSpeak: false
};

async function load() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  document.getElementById("apiKey").value = s.apiKey || "";
  document.getElementById("model").value = s.model || DEFAULTS.model;
  document.getElementById("detail").value = s.detail || DEFAULTS.detail;
  document.getElementById("maxAltChars").value = s.maxAltChars ?? DEFAULTS.maxAltChars;
  document.getElementById("autoSpeak").value = String(!!s.autoSpeak);
}

async function save() {
  const apiKey = document.getElementById("apiKey").value.trim();
  const model = document.getElementById("model").value.trim();
  const detail = document.getElementById("detail").value;
  const maxAltChars = Number(document.getElementById("maxAltChars").value);
  const autoSpeak = document.getElementById("autoSpeak").value === "true";

  await chrome.storage.sync.set({ apiKey, model, detail, maxAltChars, autoSpeak });

  const status = document.getElementById("status");
  status.textContent = "✅ Saved";
  setTimeout(() => (status.textContent = ""), 1200);
}

document.getElementById("save").addEventListener("click", save);
load();
