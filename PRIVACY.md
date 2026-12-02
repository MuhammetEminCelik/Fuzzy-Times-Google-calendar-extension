# Privacy policy – Fuzzy Times

*Last updated: 27 November 2026*

Fuzzy Times is a browser extension that changes how events look in Google Calendar on the web. This page explains what data it touches.

## What the extension reads

- It runs only on pages under `https://calendar.google.com/`.
- On those pages it reads what Google Calendar already shows you — event titles, times, dates and, on the edit page, the description — so it can decide which events to draw as fading blocks.

## What the extension stores

- **Settings** (style, language, fade length, markers).
- **Per-event settings** you choose (for example "end: or later, 30 min"). Each record is saved under a key made of Google's event id and the **calendar id**. For your main calendar the calendar id is usually **your Google account's email address**, so the stored keys contain it.
- **Pending records** for a new event that has no id yet: its title, date and start/end time, kept until the event appears in the calendar (at most 3 days).

These are saved with `chrome.storage.sync`, which is part of your own Chrome profile and is synced by Chrome between computers signed in to the same Chrome account. A small diagnostic note (whether the last Calendar visit could be read, and the Calendar language) is saved with `chrome.storage.local` on your computer only.

When you use the panel on the edit page, the extension also writes a `~` into the event title and a `⏳` line into the event description. Those changes are saved by Google Calendar itself, like any edit you make, and anyone you share the event with can see them.

## Backup files

The **Export** button on the settings page saves all stored data to a `.json` file on your computer. That file contains the same keys, so it includes your calendar ids (usually your email address) and the titles of pending events. Keep it like any other personal file and don't share it publicly.

## What the extension does not do

- It does **not** send any data to the developer or to any third party. It has no server.
- It does **not** use analytics, tracking, advertising or remote code.
- It does **not** sell or share data.
- It requests only the `storage` permission and access to `calendar.google.com`.

## Removing your data

- Settings page → **Data** → **Delete all data**: removes every setting and event record from your Chrome account (on all synced computers) and the local diagnostic note. Export a backup first if you may want them back.
- Settings page → **Data** → **Clean up old records**: removes only old one-off event records.
- Removing the extension from `chrome://extensions` also deletes its stored data.

None of these delete or change your Google Calendar events. The `~` in titles and the `⏳` lines in descriptions stay in your events; you can remove them in Google Calendar like any other text.

## Contact

Questions or problems: open an issue on the project's GitHub page: https://github.com/MuhammetEminCelik/Fuzzy-Times-Google-calendar-extension/issues
