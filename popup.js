async function load() {
  const { latestResult, latestResultAt } = await chrome.storage.local.get(["latestResult", "latestResultAt"]);
  const alt = latestResult?.alt ?? "";
  const longDesc = latestResult?.long_description ?? "";
  document.getElementById("alt").value = alt;
  document.getElementById("long").value = longDesc;

  const when = latestResultAt ? new Date(latestResultAt).toLocaleString() : "";
  document.getElementById("meta").textContent = when
    ? `Last run: ${when}`
    : "No results yet.";
}

async function copy(text) {
  await navigator.clipboard.writeText(text);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

async function ensureContentScript(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  } catch (e) {
    // restricted pages like chrome://
    throw new Error("Can't run on this page. Try a normal website tab.");
  }
}

document.getElementById("copyAlt").addEventListener("click", async () => copy(document.getElementById("alt").value));
document.getElementById("copyLong").addEventListener("click", async () => copy(document.getElementById("long").value));
document.getElementById("openOptions").addEventListener("click", () => chrome.runtime.openOptionsPage());

document.getElementById("startPick").addEventListener("click", async () => {
  const tab = await getActiveTab();
  if (!tab?.id) return;
  await ensureContentScript(tab.id);
  await chrome.runtime.sendMessage({ type: "TOGGLE_SELECT_MODE" });
  window.close();
});

load();
