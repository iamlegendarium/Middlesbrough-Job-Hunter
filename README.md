# Middlesbrough Job Hunter

Local-only job finder + tracker + reminders. Designed for iPhone without hosting.

## What this does
- Pulls jobs from RSS feeds you add.
- Filters for Middlesbrough in the listing text.
- Shows only listings from the last 14 days (configurable).
- Lets you track application status and notes.
- Exports reminders to iPhone Calendar via `.ics`.

## Setup
1. Add RSS feeds in `config/feeds.json`.
2. (Optional) Enable API sources in `config/sources.json` and set keys.
3. Install deps and run.

```bash
npm install
npm run dev
```

Open `http://localhost:5173` on your Mac, then use Safari to connect from iPhone on the same Wi-Fi by visiting the Mac's local IP.

## Reminders on iPhone
Web push notifications require HTTPS + hosting, so this app exports calendar reminders instead. Use the **Export reminders** button to add them to Calendar.

## API sources (recommended)
This app can fetch from Adzuna and Jooble. Turn them on in `config/sources.json` and set keys via environment variables.

```
ADZUNA_APP_ID=your_id
ADZUNA_APP_KEY=your_key
JOOBLE_API_KEY=your_key
```

Set them in your shell before running:

```bash
export ADZUNA_APP_ID=...
export ADZUNA_APP_KEY=...
export JOOBLE_API_KEY=...
npm run dev
```

## Queries
Update `config/queries.json` to set location, radius, and keyword list for API sources.
You can also adjust max age (days) and max results there, or directly in the Settings panel in the app.

## Feed format
```json
{
  "feeds": [
    { "name": "Example", "url": "https://example.com/jobs.rss" }
  ]
}
```
