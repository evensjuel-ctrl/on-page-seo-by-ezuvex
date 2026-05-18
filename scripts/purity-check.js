import { CHECK_IDS, PURE_DATA_POLICY } from "../lib/seo-checker.js";

const forbiddenCheckWords = [
  "backlink",
  "referring-domain",
  "domain-authority",
  "page-authority",
  "spam-score",
  "traffic-estimate",
  "google-ranking",
  "search-volume",
  "keyword-difficulty",
  "competitor-backlink"
];

const badCheckIds = CHECK_IDS.filter((id) => forbiddenCheckWords.some((word) => id.includes(word)));

if (badCheckIds.length) {
  console.error("Off-page check IDs found:", badCheckIds);
  process.exit(1);
}

if (PURE_DATA_POLICY.externalApiKeysRequired !== false) {
  console.error("Purity policy must require no external API keys.");
  process.exit(1);
}

if (PURE_DATA_POLICY.thirdPartySeoDatabasesUsed !== false) {
  console.error("Purity policy must use no third-party SEO databases.");
  process.exit(1);
}

const requiredExclusions = ["Backlinks", "Domain Authority", "Google ranking", "Search volume", "Keyword difficulty"];
const missingExclusions = requiredExclusions.filter((item) => !PURE_DATA_POLICY.excludedData.includes(item));

if (missingExclusions.length) {
  console.error("Purity policy missing exclusions:", missingExclusions);
  process.exit(1);
}

console.log("Purity check passed: only on-page/content check IDs are active; no API keys or third-party SEO databases are required.");
