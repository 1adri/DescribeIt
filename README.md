# DescribeIt

A magnifying glass can mean different things on different pages. In an article about icons, its shape might be worth describing. In a navigation bar, where clicking it opens a search page, **Search** may be all a reader needs. DescribeIt is a Chrome extension that drafts alt text with the image’s role on the page in mind.

Right-click an image and DescribeIt opens a panel with two drafts. The **short alt text** captures the point of the image in a line. The **long description** gives a chart, diagram, or screenshot more room when the details matter. You can copy either draft, listen to it, or review the model’s suggestion that an image is purely decorative.

## One image, two drafts

Imagine a line chart showing six months of library visits. DescribeIt might draft something like this.

> **Alt text**  
> Monthly library visits rose from about 2,000 in January to 3,500 in June.
>
> **Long description**  
> The chart tracks visits from January through June. Visits dip slightly in February, then rise through spring and peak at 3,500 in June.

That second draft leaves room for the February dip, which may matter to a reader interpreting the chart. Check figures, names, and visible text against the original before you publish. Review the decorative suggestion too, especially if the image links somewhere or conveys information the page doesn’t repeat.

## Get it running in Chrome

1. Download and unzip this repository, or clone it locally.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder containing [`manifest.json`](manifest.json).
4. Open **Alt Text Assistant (OpenAI)** from Chrome’s toolbar, choose **Options**, and save your OpenAI API key.

Chrome loads the source files directly. There’s no build step. Each API request uses your key and can incur usage charges.

## From image to draft

**Right-click to get a description.** On a regular webpage, right-click an image and choose **Generate alt text + description**. The result opens in the page, with buttons to copy or read aloud each draft. Open the toolbar popup to copy the most recently generated result.

**Use the shortcut for more context.** Press <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>A</kbd>, then click an image. This route can include the existing alt text, nearby caption or text, and the destination if the image is a link. It also supports some CSS background images. If Chrome hasn’t assigned the shortcut, set it at `chrome://extensions/shortcuts`.

**Preview the alt text in place.** After using the shortcut to pick a standard image, choose **Insert alt into page**. This updates the image in your current tab until the page reloads. To publish the reviewed text, add it to your website or content editor.

The toolbar’s **Pick an image** button has a message-routing issue in this version. Start from the right-click menu or shortcut. Chrome restricts extensions on internal pages and the Chrome Web Store.

## What gets sent

DescribeIt sends the selected image to the OpenAI Responses API along with the page title and URL when available. Keyboard pick mode adds the page cues described above. Chrome may ask for access to the site hosting the image, which can be different from the page you’re on. If access is denied or the host returns an unsuccessful HTTP response, DescribeIt sends the image URL instead. Private images may be inaccessible through that fallback.

Chrome sync storage holds your API key and settings. Local extension storage keeps the most recently generated result, including its image URL and, when available, its page URL.

The default model is `gpt-4.1-mini`. In **Options**, you can change the model or image detail, enable automatic read-aloud, and adjust the requested alt text length from its default of 125 characters. The length is a prompt instruction, so check the draft if your publishing tool has a strict limit.

## Inside the extension

DescribeIt is a small Manifest V3 extension written in plain JavaScript. [`content.js`](content.js) handles image selection and renders the results panel. [`background.js`](background.js) fetches the image, calls OpenAI for a structured response, and saves the latest result. The [toolbar popup](popup.html) and [options page](options.html) handle copying previous results and configuring the extension.
