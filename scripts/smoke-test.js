import { analyzePage } from "../lib/seo-checker.js";

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Best Renter Emergency Binder Checklist Guide</title>
  <meta name="description" content="A practical renter emergency binder checklist guide with documents, contacts, and safety planning pages.">
  <link rel="canonical" href="https://example.com/renter-emergency-binder">
  <meta property="og:title" content="Renter Emergency Binder">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Article"}</script>
</head>
<body>
  <h1>Renter Emergency Binder Checklist</h1>
  <h2>Documents</h2>
  <p>This renter emergency binder guide helps renters organize lease documents, emergency contacts, insurance details, medical notes, pet details, and evacuation information before a problem happens.</p>
  <p>It keeps simple, calm, printable pages ready for real life situations and makes important contact information easier to find.</p>
  <a href="/checklist">Checklist</a>
  <a href="https://example.org/resource">Helpful resource</a>
  <img src="/binder.jpg" alt="Renter emergency binder" loading="lazy">
</body>
</html>`;

const report = analyzePage({
  url: "https://example.com/renter-emergency-binder",
  finalUrl: "https://example.com/renter-emergency-binder",
  status: 200,
  ok: true,
  contentType: "text/html; charset=utf-8",
  html,
  loadTimeMs: 120,
  htmlBytes: Buffer.byteLength(html, "utf8"),
  keyword: "renter emergency binder"
});

const requiredIds = ["title-exists", "meta-description-exists", "h1-exists", "image-alt", "internal-links", "keyword-placement"];
const ids = report.checks.map((check) => check.id);
const missing = requiredIds.filter((id) => !ids.includes(id));

if (missing.length) {
  console.error("Smoke test missing check IDs:", missing);
  process.exit(1);
}

if (report.purity.thirdPartySeoDatabasesUsed !== false || report.purity.externalApiKeysRequired !== false) {
  console.error("Smoke test failed purity flags.");
  process.exit(1);
}

console.log(`Smoke test passed: score=${report.score}, checks=${report.checks.length}, issues=${report.issues.length}`);
