import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import Parser from "rss-parser";
import cron from "node-cron";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_PATH = path.join(__dirname, "data", "db.json");
const FEEDS_PATH = path.join(__dirname, "config", "feeds.json");
const SOURCES_PATH = path.join(__dirname, "config", "sources.json");
const QUERIES_PATH = path.join(__dirname, "config", "queries.json");
const PORT = process.env.PORT || 5173;
const DEFAULT_LOCATION = "Middlesbrough";

const parser = new Parser({ timeout: 15000 });

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function loadDb() {
  return readJson(DATA_PATH);
}

function saveDb(db) {
  writeJson(DATA_PATH, db);
}

function loadFeeds() {
  const cfg = readJson(FEEDS_PATH);
  return Array.isArray(cfg.feeds) ? cfg.feeds : [];
}

function loadSources() {
  return readJson(SOURCES_PATH);
}

function loadQueries() {
  return readJson(QUERIES_PATH);
}

function saveSources(data) {
  writeJson(SOURCES_PATH, data);
}

function saveQueries(data) {
  writeJson(QUERIES_PATH, data);
}

function normalizeText(value) {
  return String(value || "").toLowerCase();
}

function parseDate(value) {
  const dt = new Date(value);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function matchesLocation(job, location) {
  const needle = normalizeText(location);
  const haystack = [
    job.location,
    job.title,
    job.company,
    job.description
  ].map(normalizeText).join(" ");
  return haystack.includes(needle);
}

function toJob(feedName, item) {
  const title = item.title || "Untitled";
  const link = item.link || item.guid || "";
  const description = item.contentSnippet || item.summary || item.content || "";
  const published = item.isoDate || item.pubDate || new Date().toISOString();
  const company = item.creator || item.author || "";
  const location = item.location || item.city || "";
  return {
    id: link || `${feedName}:${title}:${published}`,
    title,
    link,
    description,
    published,
    company,
    location,
    source: feedName
  };
}

function pushJob(db, existingIds, job) {
  if (!job?.id) return false;
  if (existingIds.has(job.id)) return false;
  db.jobs.push(job);
  existingIds.add(job.id);
  return true;
}

async function fetchRssFeeds(db, existingIds) {
  const feeds = loadFeeds();
  let added = 0;
  for (const feed of feeds) {
    if (!feed.url || !feed.name) continue;
    try {
      const parsed = await parser.parseURL(feed.url);
      const items = Array.isArray(parsed.items) ? parsed.items : [];
      for (const item of items) {
        const job = toJob(feed.name, item);
        if (pushJob(db, existingIds, job)) added += 1;
      }
    } catch (err) {
      console.error(`Feed error (${feed.name}):`, err.message);
    }
  }
  return added;
}

function adzunaJobToJob(item) {
  const title = item.title || "Untitled";
  const link = item.redirect_url || item.url || "";
  const description = item.description || "";
  const published = item.created || item.updated || new Date().toISOString();
  const company = item.company?.display_name || "";
  const location = item.location?.display_name || "";
  return {
    id: `adzuna:${item.id || link || title}`,
    title,
    link,
    description,
    published,
    company,
    location,
    source: "Adzuna"
  };
}

async function fetchAdzuna(db, existingIds, queries) {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;
  if (!appId || !appKey) return 0;
  const location = queries.location || DEFAULT_LOCATION;
  const radiusKm = queries.radiusKm || 40;
  const keywords = Array.isArray(queries.keywords) && queries.keywords.length
    ? queries.keywords
    : [""];
  let added = 0;

  for (const keyword of keywords) {
    const params = new URLSearchParams({
      app_id: appId,
      app_key: appKey,
      results_per_page: "50",
      where: location,
      distance: String(radiusKm)
    });
    if (keyword) params.set("what", keyword);
    const url = `https://api.adzuna.com/v1/api/jobs/gb/search/1?${params}`;
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      const results = Array.isArray(data.results) ? data.results : [];
      for (const item of results) {
        const job = adzunaJobToJob(item);
        if (pushJob(db, existingIds, job)) added += 1;
      }
    } catch (err) {
      console.error("Adzuna error:", err.message);
    }
  }
  return added;
}

function joobleJobToJob(item) {
  const title = item.title || "Untitled";
  const link = item.link || "";
  const description = item.snippet || item.description || "";
  const published = item.updated || item.date || new Date().toISOString();
  const company = item.company || "";
  const location = item.location || "";
  return {
    id: `jooble:${item.id || link || title}`,
    title,
    link,
    description,
    published,
    company,
    location,
    source: "Jooble"
  };
}

async function fetchJooble(db, existingIds, queries) {
  const apiKey = process.env.JOOBLE_API_KEY;
  if (!apiKey) return 0;
  const location = queries.location || DEFAULT_LOCATION;
  const keywords = Array.isArray(queries.keywords) && queries.keywords.length
    ? queries.keywords
    : [""];
  let added = 0;

  for (const keyword of keywords) {
    const payload = {
      keywords: keyword,
      location,
      radius: queries.radiusKm || 40
    };
    try {
      const res = await fetch(`https://jooble.org/api/${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) continue;
      const data = await res.json();
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];
      for (const item of jobs) {
        const job = joobleJobToJob(item);
        if (pushJob(db, existingIds, job)) added += 1;
      }
    } catch (err) {
      console.error("Jooble error:", err.message);
    }
  }
  return added;
}

async function fetchFeedsOnce() {
  const sources = loadSources();
  const queries = loadQueries();
  const db = loadDb();
  const existingIds = new Set(db.jobs.map((j) => j.id));
  let added = 0;

  if (sources.rss) added += await fetchRssFeeds(db, existingIds);
  if (sources.adzuna) added += await fetchAdzuna(db, existingIds, queries);
  if (sources.jooble) added += await fetchJooble(db, existingIds, queries);

  db.lastFetch = new Date().toISOString();
  saveDb(db);
  return { added, total: db.jobs.length };
}

function getUpcomingReminders(applications, days = 30) {
  const now = new Date();
  const limit = new Date(now);
  limit.setDate(limit.getDate() + days);
  return applications.filter((app) => {
    if (!app.nextActionAt) return false;
    const when = new Date(app.nextActionAt);
    return when >= now && when <= limit;
  });
}

function buildIcs(applications) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Job Hunter//EN"
  ];

  for (const app of applications) {
    const dt = new Date(app.nextActionAt);
    if (Number.isNaN(dt.getTime())) continue;
    const stamp = dt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const title = (app.title || "Job Follow-up").replace(/\n/g, " ");
    const notes = (app.notes || "").replace(/\n/g, " ");
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${app.id}@job-hunter`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART:${stamp}`);
    lines.push(`SUMMARY:${title}`);
    if (notes) lines.push(`DESCRIPTION:${notes}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/jobs", (req, res) => {
  const db = loadDb();
  const queries = loadQueries();
  const location = req.query.location || queries.location || DEFAULT_LOCATION;
  const q = normalizeText(req.query.q || "");
  const maxAgeDays = Number(req.query.maxAgeDays || queries.maxAgeDays || 14);
  const maxResults = Number(req.query.maxResults || queries.maxResults || 500);
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - maxAgeDays);

  const filtered = db.jobs.filter((job) => {
    if (!matchesLocation(job, location)) return false;
    const published = parseDate(job.published);
    if (!published) return false;
    return published >= cutoff;
  });
  const searched = q
    ? filtered.filter((job) => {
        const haystack = normalizeText(`${job.title} ${job.company} ${job.description}`);
        return haystack.includes(q);
      })
    : filtered;
  const sorted = searched.sort((a, b) => {
    const da = parseDate(a.published) || new Date(0);
    const db = parseDate(b.published) || new Date(0);
    return db - da;
  });
  res.json({ jobs: sorted.slice(0, maxResults), lastFetch: db.lastFetch });
});

app.post("/api/jobs/refresh", async (req, res) => {
  const result = await fetchFeedsOnce();
  res.json(result);
});

app.get("/api/applications", (req, res) => {
  const db = loadDb();
  res.json({ applications: db.applications });
});

app.post("/api/applications", (req, res) => {
  const db = loadDb();
  const { jobId, status, notes, nextActionAt, title, link, company } = req.body || {};
  const job = db.jobs.find((j) => j.id === jobId);
  const appEntry = {
    id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    jobId: jobId || null,
    title: job?.title || title || "Untitled",
    link: job?.link || link || "",
    company: job?.company || company || "",
    status: status || "saved",
    notes: notes || "",
    nextActionAt: nextActionAt || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  db.applications.unshift(appEntry);
  saveDb(db);
  res.json(appEntry);
});

app.delete("/api/applications", (req, res) => {
  const db = loadDb();
  db.applications = [];
  saveDb(db);
  res.json({ ok: true });
});

app.delete("/api/applications/:id", (req, res) => {
  const db = loadDb();
  const before = db.applications.length;
  db.applications = db.applications.filter((a) => a.id !== req.params.id);
  if (db.applications.length === before) return res.status(404).json({ error: "Not found" });
  saveDb(db);
  res.json({ ok: true });
});

app.patch("/api/applications/:id", (req, res) => {
  const db = loadDb();
  const entry = db.applications.find((a) => a.id === req.params.id);
  if (!entry) return res.status(404).json({ error: "Not found" });
  const { status, notes, nextActionAt } = req.body || {};
  if (status) entry.status = status;
  if (notes !== undefined) entry.notes = notes;
  if (nextActionAt !== undefined) entry.nextActionAt = nextActionAt;
  entry.updatedAt = new Date().toISOString();
  saveDb(db);
  res.json(entry);
});

app.get("/api/reminders.ics", (req, res) => {
  const db = loadDb();
  const upcoming = getUpcomingReminders(db.applications);
  const ics = buildIcs(upcoming);
  res.setHeader("Content-Type", "text/calendar");
  res.send(ics);
});

app.get("/api/config", (req, res) => {
  res.json({ sources: loadSources(), queries: loadQueries() });
});

app.put("/api/config", (req, res) => {
  const { sources, queries } = req.body || {};
  if (sources) saveSources(sources);
  if (queries) saveQueries(queries);
  res.json({ ok: true, sources: loadSources(), queries: loadQueries() });
});

const shouldRefreshOnce = process.argv.includes("--refresh-once");
if (shouldRefreshOnce) {
  fetchFeedsOnce().then((result) => {
    console.log(`Fetched: +${result.added}, total ${result.total}`);
    process.exit(0);
  });
} else {
  cron.schedule("*/30 * * * *", () => {
    fetchFeedsOnce();
  });

  app.listen(PORT, () => {
    console.log(`Job Hunter running on http://localhost:${PORT}`);
  });
}
