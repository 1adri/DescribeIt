# Alt Text Assistant (OpenAI) — Chrome Extension

## Install (Developer Mode)
1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this folder

## Setup
- Open extension **Options** and paste your OpenAI API key.

## Use
- Click the extension icon → **Pick an image** → click any image on the page
- Or **right‑click** an image → “Generate alt text + description”
- Or press **Alt+Shift+A** to toggle pick mode

## Notes
- Some pages (like `chrome://` or the Chrome Web Store) block extensions from running scripts.
- Some images may not be fetchable due to site restrictions; the extension will fall back to sending the image URL when it can't fetch bytes.
