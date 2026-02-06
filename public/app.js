const jobsEl = document.getElementById("jobs");
const applicationsEl = document.getElementById("applications");
const remindersEl = document.getElementById("reminders");
const searchEl = document.getElementById("search");
const lastFetchEl = document.getElementById("lastFetch");
const manualTitleEl = document.getElementById("manualTitle");
const manualCompanyEl = document.getElementById("manualCompany");
const manualLinkEl = document.getElementById("manualLink");
const cfgLocationEl = document.getElementById("cfgLocation");
const cfgKeywordsEl = document.getElementById("cfgKeywords");
const cfgRadiusEl = document.getElementById("cfgRadius");
const cfgMaxAgeEl = document.getElementById("cfgMaxAge");
const cfgMaxResultsEl = document.getElementById("cfgMaxResults");
const srcRssEl = document.getElementById("srcRss");
const srcAdzunaEl = document.getElementById("srcAdzuna");
const srcJoobleEl = document.getElementById("srcJooble");

async function fetchJobs(query = "") {
  const params = new URLSearchParams({ q: query });
  if (cfgMaxAgeEl.value) params.set("maxAgeDays", cfgMaxAgeEl.value);
  if (cfgMaxResultsEl.value) params.set("maxResults", cfgMaxResultsEl.value);
  if (cfgLocationEl.value) params.set("location", cfgLocationEl.value);
  const res = await fetch(`/api/jobs?${params}`);
  return res.json();
}

async function fetchApplications() {
  const res = await fetch("/api/applications");
  return res.json();
}

async function refreshFeeds() {
  await fetch("/api/jobs/refresh", { method: "POST" });
}

async function fetchConfig() {
  const res = await fetch("/api/config");
  return res.json();
}

async function saveConfig(payload) {
  await fetch("/api/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

function formatDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString();
}

function renderJobs(jobs) {
  jobsEl.innerHTML = "";
  if (!jobs.length) {
    jobsEl.innerHTML = "<p>No jobs found yet. Add feeds and refresh.</p>";
    return;
  }

  for (const job of jobs) {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <h3>${job.title}</h3>
      <div class="meta">${job.company || "Unknown company"} · ${job.location || ""}</div>
      <a href="${job.link}" target="_blank" rel="noreferrer">Open listing</a>
      <div class="meta">${formatDate(job.published)}</div>
      <button class="secondary" data-id="${job.id}">Track this</button>
    `;
    card.querySelector("button").addEventListener("click", async () => {
      await createApplication(job.id);
      await loadAll();
    });
    jobsEl.appendChild(card);
  }
}

function renderApplications(applications) {
  applicationsEl.innerHTML = "";
  if (!applications.length) {
    applicationsEl.innerHTML = "<p>No tracked applications yet.</p>";
    return;
  }
  for (const app of applications) {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <h3>${app.title}</h3>
      <div class="meta">${app.company || ""}</div>
      <div class="tag">${app.status}</div>
      <div class="meta">Next action: ${formatDate(app.nextActionAt) || "none"}</div>
      <textarea data-id="${app.id}" rows="2" placeholder="Notes">${app.notes || ""}</textarea>
      <div class="toolbar">
        <select data-status="${app.id}">
          ${["saved", "applied", "interview", "offer", "rejected", "archived"]
            .map((s) => `<option value="${s}" ${app.status === s ? "selected" : ""}>${s}</option>`)
            .join("")}
        </select>
        <input type="datetime-local" data-next="${app.id}" />
        <button data-save="${app.id}">Save</button>
        <button data-delete="${app.id}" class="secondary">Delete</button>
      </div>
    `;

    const nextInput = card.querySelector("input[data-next]");
    if (app.nextActionAt) {
      const dt = new Date(app.nextActionAt);
      if (!Number.isNaN(dt.getTime())) {
        nextInput.value = dt.toISOString().slice(0, 16);
      }
    }

    card.querySelector("button[data-save]").addEventListener("click", async () => {
      const status = card.querySelector("select").value;
      const notes = card.querySelector("textarea").value;
      const nextActionAt = nextInput.value ? new Date(nextInput.value).toISOString() : null;
      await updateApplication(app.id, { status, notes, nextActionAt });
      await loadAll();
    });

    card.querySelector("button[data-delete]").addEventListener("click", async () => {
      await deleteApplication(app.id);
      await loadAll();
    });

    applicationsEl.appendChild(card);
  }
}

function renderReminders(applications) {
  const upcoming = applications.filter((app) => app.nextActionAt);
  remindersEl.innerHTML = "";
  if (!upcoming.length) {
    remindersEl.innerHTML = "<p>No reminders scheduled.</p>";
    return;
  }
  for (const app of upcoming) {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <h3>${app.title}</h3>
      <div class="meta">${formatDate(app.nextActionAt)}</div>
      <div class="meta">${app.status}</div>
    `;
    remindersEl.appendChild(card);
  }
}

async function createApplication(jobId) {
  await fetch("/api/applications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobId })
  });
}

async function createManualApplication() {
  const title = manualTitleEl.value.trim();
  if (!title) return;
  await fetch("/api/applications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title,
      company: manualCompanyEl.value.trim(),
      link: manualLinkEl.value.trim()
    })
  });
  manualTitleEl.value = "";
  manualCompanyEl.value = "";
  manualLinkEl.value = "";
}

async function updateApplication(id, payload) {
  await fetch(`/api/applications/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

async function deleteApplication(id) {
  await fetch(`/api/applications/${id}`, { method: "DELETE" });
}

async function clearAllApplications() {
  await fetch("/api/applications", { method: "DELETE" });
}

async function loadAll() {
  const [jobData, appData] = await Promise.all([fetchJobs(searchEl.value), fetchApplications()]);
  renderJobs(jobData.jobs || []);
  renderApplications(appData.applications || []);
  renderReminders(appData.applications || []);
  lastFetchEl.textContent = `Last fetch: ${jobData.lastFetch || "never"}`;
}

searchEl.addEventListener("input", () => loadAll());

document.getElementById("refresh").addEventListener("click", async () => {
  await refreshFeeds();
  await loadAll();
});

document.getElementById("exportIcs").addEventListener("click", () => {
  window.location.href = "/api/reminders.ics";
});

document.getElementById("manualAdd").addEventListener("click", async () => {
  await createManualApplication();
  await loadAll();
});

document.getElementById("clearAll").addEventListener("click", async () => {
  if (!confirm("Delete all tracked applications?")) return;
  await clearAllApplications();
  await loadAll();
});

document.getElementById("saveConfig").addEventListener("click", async () => {
  const keywords = cfgKeywordsEl.value
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  await saveConfig({
    sources: {
      rss: srcRssEl.checked,
      adzuna: srcAdzunaEl.checked,
      jooble: srcJoobleEl.checked
    },
    queries: {
      location: cfgLocationEl.value || "Middlesbrough",
      keywords,
      radiusKm: Number(cfgRadiusEl.value || 40),
      maxAgeDays: Number(cfgMaxAgeEl.value || 14),
      maxResults: Number(cfgMaxResultsEl.value || 500)
    }
  });
  await loadAll();
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js");
}

async function loadConfigIntoUI() {
  const data = await fetchConfig();
  const { sources, queries } = data;
  cfgLocationEl.value = queries.location || "Middlesbrough";
  cfgKeywordsEl.value = (queries.keywords || []).join(", ");
  cfgRadiusEl.value = queries.radiusKm || 40;
  cfgMaxAgeEl.value = queries.maxAgeDays || 14;
  cfgMaxResultsEl.value = queries.maxResults || 500;
  srcRssEl.checked = Boolean(sources.rss);
  srcAdzunaEl.checked = Boolean(sources.adzuna);
  srcJoobleEl.checked = Boolean(sources.jooble);
}

await loadConfigIntoUI();
loadAll();
