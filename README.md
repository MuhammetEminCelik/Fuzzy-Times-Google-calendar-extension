# Fuzzy Times: Approximate Event Times

*[Türkçe](README.tr.md)*

A Chrome extension for **Google Calendar on the web** that shows events whose start or end time is uncertain as **fading blocks**.

"The meeting starts at 2 pm, but who knows when it ends" — with Fuzzy Times the bottom of that event slowly fades out instead of pretending it ends at exactly 3 pm. The fade is drawn in the **day** and **week** views; in the **month** and **schedule** views a marker is added to the time instead (`~14:00` around, `14:00+` or later, `≤14:00` or earlier).

<p align="center">
  <img src="docs/images/calendar-event.png" alt="A Team Meeting event from 14:30 to around 18:30 in the week view; its bottom fades out with stripes" width="267">
</p>

**Languages:** English, Türkçe, Deutsch, Français, Español, Português (Brasil), 日本語, Azərbaycan dili. The extension follows the language of your Google Calendar; you can also pick one in the settings.

## Install

### From the Chrome Web Store (recommended)

Install **[Fuzzy Times from the Chrome Web Store](https://chromewebstore.google.com/detail/fuzzy-times-approximate-e/ehnmfeagibegjdeonpflahggiloacpbm)**, then reload your Google Calendar tab. This version updates by itself.

> **Moving from a GitHub install?** The store version is a separate extension for Chrome, so it doesn't see the old one's data. In the old copy go to **Settings → Data → Export saved event settings**, remove it in `chrome://extensions`, install from the store, then use **Import** in its settings.

### From GitHub (manual)

1. Open the **Releases** page of this repository (right side of the main page) and download the `.zip` of the latest version. (The green **Code → Download ZIP** button gives you the unreleased development version instead.)
2. Unzip it somewhere you won't delete (e.g. `Documents\fuzzy-times`).
3. Open `chrome://extensions` in Chrome.
4. Turn on **Developer mode** (top right).
5. Click **Load unpacked** and choose the unzipped folder (the one that contains `manifest.json`).
6. Reload your Google Calendar tab.

> Chrome reads the extension from that folder every time it starts, so don't move or delete it.

### Updating a GitHub install

The Chrome Web Store version updates automatically. Extensions installed from GitHub don't update by themselves. To hear about new versions, click **Watch → Custom → Releases** at the top of this repository. To update:

1. Download the new release `.zip` and unzip it.
2. Copy its contents **into your existing folder**, replacing the old files. Keep the same folder.
3. In `chrome://extensions`, click the reload button (↻) on Fuzzy Times.
4. Reload your Google Calendar tab.

> **Why the same folder?** Chrome gives an unpacked extension its identity from the folder's location. If you load the new version from a different folder, Chrome treats it as a different extension and you won't see your settings and saved event margins. To be safe, export a backup first: **Settings → Data → Export saved event settings**. If you do end up in a new folder, use **Import** there and remove the old copy.

## Use

### From the quick create popup (easiest)

Click an empty slot; under the title field you get two buttons: **~ Start uncertain** and **End uncertain ~**. Type the title first, then press a button (press again to remove it). For direction and margin, open **More options**.

### Mark it in the title

Put a `~` in the event title:

| Title         | Meaning                               |
| ------------- | ------------------------------------- |
| `Meeting ~`   | End time uncertain (the bottom fades) |
| `~ Meeting`   | Start time uncertain (the top fades)  |
| `~ Meeting ~` | Both uncertain                        |

The `~` is part of the title, so you also see it in the Google Calendar app on your phone. On the computer the extension draws the fade and can hide the `~`.

### Set the details (recommended)

1. Open the event's full edit page (pencil icon, or **More options** for a new event).
2. Above the description you'll find **⏳ Approximate time (Fuzzy Times)**. For **Start** and **End** choose:
   - **Exact** – that side is not uncertain.
   - **around** – the middle of the fade sits on that time ("around 2").
   - **or later** – the fade starts at that time and runs later ("2 or a bit later").
   - **or earlier** – the fade starts before that time and ends on it ("2 or earlier").
3. **margin** is the length of the fade: auto, 10–120 min, or "custom…".
4. The extension writes the `~` into the title and a `⏳ …` line into the description (you can read it on your phone).
5. Click **Save**. Nothing is stored if you click **Cancel**.

![The Approximate time panel: Start exact, End around, custom margin 40 min. Preview: 14:30 - ~18:30, end fade 40 min](docs/images/edit-panel.png)

On a recurring event (a weekly class, say) the setting applies to the whole series.

### Settings

Click the Fuzzy Times icon in Chrome's toolbar (puzzle-piece menu). You can choose the language, the fade style (fade, stripes, dashed edge, fade + stripes), what happens when fades overlap, the automatic fade length, the markers, and back up or clean up your saved event settings. Changes are saved automatically.

![The four fade styles: Fade, Stripes, Dashed edge, Fade + stripes](docs/images/fade-styles.png)

![When fades overlap: Blend colors, Blend like light, Don't blend (top one covers)](docs/images/overlap-blend.png)

## Privacy

Fuzzy Times runs only on `calendar.google.com` and sends **nothing** anywhere: no servers, no analytics, no tracking. The margins you set are stored in your own Chrome account (`chrome.storage.sync`); the stored keys include the calendar id, which is usually your email address. **Settings → Data → Delete all data** removes everything. Details: [PRIVACY.md](PRIVACY.md).

## When Google changes Calendar

The extension reads Google Calendar's page, and Google can change that page at any time. Fuzzy Times is built to fail safely:

- In the day/week views the time is taken from the event block's **position**, not from text, so it doesn't depend on the language.
- An event the extension can't read is simply left as Google drew it.
- If it hits repeated errors it **pauses itself** on that page and restores the normal look.
- If events can no longer be read, the toolbar icon shows **!** and the settings page explains what happened. Your `~` markers stay in your titles, so nothing is lost.

If you see the **!**, please [open an issue on GitHub](https://github.com/MuhammetEminCelik/Fuzzy-Times-Google-calendar-extension/issues).

## Known limitations

- **All-day events** have no time to fade, so a `~` in their title stays visible as it is.
- With the striped styles, when **three or more** tails overlap in the same spot, only the top two interlock exactly (stripes have two phases).
- Only the **web** version of Google Calendar in Chrome (and Chromium browsers such as Edge, Brave, Opera) is supported.

## Troubleshooting

- **Something looks stuck:** `chrome://extensions` → Fuzzy Times → reload (circular arrow), then reload the Calendar tab.
- **"Couldn't save" or import errors:** Chrome's sync storage allows about 100 KB and 512 items. See how full it is under **Data** in the settings; export a backup, then **Clean up old records** (older than 180 days).
- **Another computer:** if you're signed in to Chrome with sync on, your settings follow you; install the extension there as well.
- **Phone:** Chrome on Android/iOS doesn't run extensions. The `~` in titles and the `⏳` line in descriptions still tell you an event is approximate.

## Development

No build step. The extension is plain JavaScript:

| File | What it does |
|---|---|
| `src/i18n.js` | Translations and language selection |
| `src/core.js` | Pure helpers: time/date parsing in every language, fade geometry |
| `src/store.js` | Storage (`chrome.storage.sync`) |
| `src/content.js` | Draws the fades in the Calendar views; protection layer |
| `src/editor.js` | The panel on the edit page and the quick-create buttons |
| `options/` | Settings page |
| `tests/harness.html` | A fake Calendar page plus unit tests; open it through any local web server |

To run the tests: start a web server in the project folder (for example `python -m http.server 8765`) and open `http://localhost:8765/tests/harness.html`.

## License

[MIT](LICENSE) © 2026 Muhammet Emin Çelik
