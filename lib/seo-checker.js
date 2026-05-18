import * as cheerio from "cheerio";
import dns from "node:dns/promises";
import net from "node:net";
import { performance } from "node:perf_hooks";

export const PURE_DATA_POLICY = Object.freeze({
  scope: "Pure on-page/content SEO only",
  dataSources: [
    "Target URL HTTP response",
    "Target page final HTML",
    "Visible text extracted from the target HTML",
    "Meta tags, headings, links, images, canonical, robots meta, social tags, and structured data found in the target HTML",
    "Same-origin /robots.txt",
    "Same-origin /sitemap.xml"
  ],
  excludedData: [
    "Backlinks",
    "Referring domains",
    "Domain Authority",
    "Page Authority",
    "Spam score",
    "Estimated traffic",
    "Google ranking",
    "Search volume",
    "Keyword difficulty",
    "Competitor off-page data",
    "Google Search Console data",
    "Third-party SEO database metrics"
  ],
  externalApiKeysRequired: false,
  thirdPartySeoDatabasesUsed: false
});

export const CHECK_IDS = Object.freeze([
  "http-status",
  "https",
  "title-exists",
  "title-length",
  "meta-description-exists",
  "meta-description-length",
  "h1-exists",
  "h1-count",
  "heading-order",
  "word-count",
  "canonical",
  "robots-meta",
  "viewport",
  "lang",
  "charset",
  "image-alt",
  "image-lazy",
  "internal-links",
  "anchor-text",
  "structured-data",
  "social-tags",
  "load-time-basic",
  "keyword-placement",
  "robots-txt",
  "sitemap-xml"
]);

const MAX_HTML_BYTES = Number(process.env.MAX_HTML_BYTES || 2_500_000);
const TIMEOUT_MS = Number(process.env.CHECK_TIMEOUT_MS || 12_000);
const MAX_REDIRECTS = Number(process.env.MAX_REDIRECTS || 6);
const BOT_UA = "PureOnPageSEOChecker/2.0 (+api-free; on-page-only)";

export function normalizeInputUrl(input) {
  if (!input || typeof input !== "string") throw new Error("URL is required");
  const trimmed = input.trim();
  if (trimmed.length > 2048) throw new Error("URL is too long");

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withProtocol);

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http and https URLs are allowed");
  }

  parsed.hash = "";
  parsed.username = "";
  parsed.password = "";
  return parsed;
}

function isPrivateIp(ip) {
  const version = net.isIP(ip);
  if (!version) return true;

  if (version === 4) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }

  const lower = ip.toLowerCase();
  return (
    lower === "::" ||
    lower === "::1" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80") ||
    lower.startsWith("2001:db8")
  );
}

async function assertPublicHostname(urlObj) {
  const hostname = urlObj.hostname.toLowerCase();

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0" ||
    hostname === "::1"
  ) {
    throw new Error("Localhost and private hosts are blocked");
  }

  const directIpVersion = net.isIP(hostname);
  if (directIpVersion && isPrivateIp(hostname)) {
    throw new Error("Private IP addresses are blocked");
  }

  if (!directIpVersion) {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length || records.some((record) => isPrivateIp(record.address))) {
      throw new Error("Host resolves to a private or invalid IP address");
    }
  }
}

async function readLimitedText(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) return await response.text();

  const chunks = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > maxBytes) throw new Error(`HTML is too large. Limit is ${maxBytes} bytes`);
    chunks.push(value);
  }

  return Buffer.concat(chunks).toString("utf8");
}

export async function fetchWithRedirects(startUrl) {
  let current = normalizeInputUrl(startUrl).toString();
  const redirects = [];
  const started = performance.now();

  for (let i = 0; i <= MAX_REDIRECTS; i += 1) {
    const urlObj = normalizeInputUrl(current);
    await assertPublicHostname(urlObj);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await fetch(urlObj, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": BOT_UA,
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5"
        }
      });
      clearTimeout(timer);

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location) break;
        const next = new URL(location, urlObj).toString();
        redirects.push({ from: urlObj.toString(), to: next, status: response.status });
        current = next;
        continue;
      }

      const contentType = response.headers.get("content-type") || "";
      const html = await readLimitedText(response, MAX_HTML_BYTES);

      return {
        finalUrl: urlObj.toString(),
        status: response.status,
        ok: response.ok,
        contentType,
        html,
        redirects,
        loadTimeMs: Math.round(performance.now() - started),
        htmlBytes: Buffer.byteLength(html, "utf8")
      };
    } catch (err) {
      clearTimeout(timer);
      if (err.name === "AbortError") throw new Error("Request timed out");
      throw err;
    }
  }

  throw new Error(`Too many redirects. Maximum allowed: ${MAX_REDIRECTS}`);
}

function visibleText($) {
  const clone = $.root().clone();
  clone.find("script, style, noscript, svg, canvas, template, iframe").remove();
  return clone.text().replace(/\s+/g, " ").trim();
}

function wordsFromText(text) {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu);
  return matches || [];
}

function includesKeyword(text, keyword) {
  if (!keyword) return false;
  return String(text || "").toLowerCase().includes(String(keyword).toLowerCase());
}

function getMeta($, selector) {
  return ($(selector).attr("content") || "").trim();
}

function addCheck(checks, { id, category, label, status, weight = 0, evidence = "", recommendation = "" }) {
  checks.push({ id, category, label, status, weight, evidence, recommendation });
}

function scoreFromChecks(checks) {
  const total = checks.reduce((sum, c) => sum + (c.weight || 0), 0);
  const earned = checks.reduce((sum, c) => sum + (c.status === "pass" ? c.weight || 0 : 0), 0);
  return total ? Math.round((earned / total) * 100) : 0;
}

export function analyzePage({ url, finalUrl, status, ok, contentType, html, redirects = [], loadTimeMs = 0, htmlBytes = 0, keyword = "" }) {
  const $ = cheerio.load(html || "", { decodeEntities: true });
  const pageUrl = finalUrl || url;
  const pageOrigin = new URL(pageUrl).origin;
  const checks = [];

  const title = ($("title").first().text() || "").replace(/\s+/g, " ").trim();
  const metaDescription = getMeta($, 'meta[name="description" i]');
  const h1s = $("h1").map((_, el) => $(el).text().replace(/\s+/g, " ").trim()).get().filter(Boolean);
  const headings = $("h1,h2,h3,h4,h5,h6").map((_, el) => ({
    level: Number(el.tagName.slice(1)),
    text: $(el).text().replace(/\s+/g, " ").trim()
  })).get().filter((h) => h.text);

  const canonical = ($('link[rel="canonical" i]').first().attr("href") || "").trim();
  const robotsMeta = getMeta($, 'meta[name="robots" i]') || getMeta($, 'meta[name="googlebot" i]');
  const viewport = getMeta($, 'meta[name="viewport" i]');
  const charset = ($("meta[charset]").first().attr("charset") || getMeta($, 'meta[http-equiv="content-type" i]')).trim();
  const lang = ($("html").attr("lang") || "").trim();
  const text = visibleText($);
  const words = wordsFromText(text);
  const wordCount = words.length;

  const imageItems = $("img").map((_, el) => ({
    src: ($(el).attr("src") || $(el).attr("data-src") || "").trim(),
    alt: ($(el).attr("alt") || "").trim(),
    loading: ($(el).attr("loading") || "").trim()
  })).get();
  const imagesWithoutAlt = imageItems.filter((img) => !img.alt).length;
  const lazyImages = imageItems.filter((img) => img.loading.toLowerCase() === "lazy").length;

  const links = $("a[href]").map((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    const anchor = $(el).text().replace(/\s+/g, " ").trim() || ($(el).attr("aria-label") || "").trim();
    let absolute = "";
    let type = "invalid";

    try {
      const abs = new URL(href, pageUrl);
      absolute = abs.toString();
      if (["mailto:", "tel:", "javascript:"].includes(abs.protocol)) type = "special";
      else type = abs.origin === pageOrigin ? "internal" : "external";
    } catch {
      type = "invalid";
    }

    return { href, absolute, anchor, type };
  }).get();

  const internalLinks = links.filter((l) => l.type === "internal");
  const externalLinks = links.filter((l) => l.type === "external");
  const emptyAnchorLinks = links.filter((l) => ["internal", "external"].includes(l.type) && !l.anchor).length;

  const jsonLdCount = $('script[type="application/ld+json" i]').length;
  const microdataCount = $("[itemscope]").length;
  const rdfaCount = $("[typeof],[property]").length;
  const ogTags = $('meta[property^="og:" i]').length;
  const twitterTags = $('meta[name^="twitter:" i]').length;
  const titleLength = title.length;

  addCheck(checks, {
    id: "http-status",
    category: "Crawlability",
    label: "Page returns successful HTTP status",
    status: ok ? "pass" : "fail",
    weight: 8,
    evidence: `HTTP status: ${status}`,
    recommendation: "Fix server errors, access restrictions, or broken URLs."
  });

  addCheck(checks, {
    id: "https",
    category: "Technical",
    label: "Page uses HTTPS",
    status: pageUrl.startsWith("https://") ? "pass" : "fail",
    weight: 5,
    evidence: `Final URL: ${pageUrl}`,
    recommendation: "Use HTTPS for public pages."
  });

  addCheck(checks, {
    id: "title-exists",
    category: "Content",
    label: "Title tag exists",
    status: title ? "pass" : "fail",
    weight: 8,
    evidence: title ? `<title>${title}</title>` : "No <title> tag text found.",
    recommendation: "Add a descriptive, page-specific title tag."
  });

  addCheck(checks, {
    id: "title-length",
    category: "Content",
    label: "Title length is usable",
    status: titleLength >= 20 && titleLength <= 70 ? "pass" : "warn",
    weight: 4,
    evidence: `Title length: ${titleLength} characters`,
    recommendation: "Keep the title clear and concise. Avoid empty, vague, or overly long titles."
  });

  addCheck(checks, {
    id: "meta-description-exists",
    category: "Content",
    label: "Meta description exists",
    status: metaDescription ? "pass" : "fail",
    weight: 7,
    evidence: metaDescription || "No meta description found.",
    recommendation: "Add a unique summary that helps users understand the page."
  });

  addCheck(checks, {
    id: "meta-description-length",
    category: "Content",
    label: "Meta description length is usable",
    status: metaDescription.length >= 50 && metaDescription.length <= 180 ? "pass" : "warn",
    weight: 3,
    evidence: `Meta description length: ${metaDescription.length} characters`,
    recommendation: "Use a helpful, human-readable description. Exact search-result display length can vary."
  });

  addCheck(checks, {
    id: "h1-exists",
    category: "Content",
    label: "H1 exists",
    status: h1s.length > 0 ? "pass" : "fail",
    weight: 7,
    evidence: h1s.length ? h1s.join(" | ") : "No H1 found.",
    recommendation: "Add a clear main heading that describes the page content."
  });

  addCheck(checks, {
    id: "h1-count",
    category: "Content",
    label: "H1 usage is clean",
    status: h1s.length === 1 ? "pass" : h1s.length === 0 ? "fail" : "warn",
    weight: 3,
    evidence: `H1 count: ${h1s.length}`,
    recommendation: "One clear primary H1 is usually best for audit clarity."
  });

  const headingJump = headings.some((h, index) => index > 0 && h.level - headings[index - 1].level > 1);
  addCheck(checks, {
    id: "heading-order",
    category: "Content",
    label: "Heading hierarchy has no large jumps",
    status: !headingJump ? "pass" : "warn",
    weight: 3,
    evidence: headings.slice(0, 8).map((h) => `H${h.level}: ${h.text}`).join(" | ") || "No headings found.",
    recommendation: "Avoid jumping from H1 to H4, etc. Use headings to make the structure clear."
  });

  addCheck(checks, {
    id: "word-count",
    category: "Content",
    label: "Page has enough visible text",
    status: wordCount >= 250 ? "pass" : wordCount >= 100 ? "warn" : "fail",
    weight: 6,
    evidence: `Visible word count: ${wordCount}`,
    recommendation: "Add useful, original content if the page is thin."
  });

  addCheck(checks, {
    id: "canonical",
    category: "Indexing",
    label: "Canonical tag exists",
    status: canonical ? "pass" : "warn",
    weight: 4,
    evidence: canonical || "No canonical tag found.",
    recommendation: "Add a canonical URL when duplicate or alternate URLs may exist."
  });

  addCheck(checks, {
    id: "robots-meta",
    category: "Indexing",
    label: "Robots meta does not block indexing",
    status: /noindex/i.test(robotsMeta) ? "fail" : "pass",
    weight: 7,
    evidence: robotsMeta || "No robots meta tag found, so no page-level block detected.",
    recommendation: "Remove noindex if this page should be eligible for search indexing."
  });

  addCheck(checks, {
    id: "viewport",
    category: "Technical",
    label: "Mobile viewport meta exists",
    status: viewport ? "pass" : "fail",
    weight: 5,
    evidence: viewport || "No viewport meta tag found.",
    recommendation: "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">."
  });

  addCheck(checks, {
    id: "lang",
    category: "Technical",
    label: "HTML lang attribute exists",
    status: lang ? "pass" : "warn",
    weight: 2,
    evidence: lang ? `<html lang=\"${lang}\">` : "No html lang attribute found.",
    recommendation: "Add a language attribute such as <html lang=\"en\">."
  });

  addCheck(checks, {
    id: "charset",
    category: "Technical",
    label: "Charset is declared",
    status: charset ? "pass" : "warn",
    weight: 2,
    evidence: charset || "No charset declaration found.",
    recommendation: "Declare UTF-8 with <meta charset=\"utf-8\">."
  });

  addCheck(checks, {
    id: "image-alt",
    category: "Images",
    label: "Images have alt text",
    status: imageItems.length === 0 ? "pass" : imagesWithoutAlt === 0 ? "pass" : "warn",
    weight: 5,
    evidence: `Images: ${imageItems.length}; missing alt: ${imagesWithoutAlt}`,
    recommendation: "Add descriptive alt text to meaningful images. Decorative images can use empty alt intentionally."
  });

  addCheck(checks, {
    id: "image-lazy",
    category: "Images",
    label: "Some images use lazy loading",
    status: imageItems.length === 0 || lazyImages > 0 ? "pass" : "warn",
    weight: 2,
    evidence: `Images with loading=\"lazy\": ${lazyImages}/${imageItems.length}`,
    recommendation: "Lazy-load non-critical images where appropriate."
  });

  addCheck(checks, {
    id: "internal-links",
    category: "Links",
    label: "Internal links exist",
    status: internalLinks.length > 0 ? "pass" : "warn",
    weight: 4,
    evidence: `Internal links: ${internalLinks.length}`,
    recommendation: "Add useful internal links so users and crawlers can discover related pages."
  });

  addCheck(checks, {
    id: "anchor-text",
    category: "Links",
    label: "Links have anchor text",
    status: emptyAnchorLinks === 0 ? "pass" : "warn",
    weight: 3,
    evidence: `Links with empty anchor text: ${emptyAnchorLinks}`,
    recommendation: "Use descriptive link text for important links."
  });

  addCheck(checks, {
    id: "structured-data",
    category: "Enhancements",
    label: "Structured data is present",
    status: jsonLdCount + microdataCount + rdfaCount > 0 ? "pass" : "warn",
    weight: 3,
    evidence: `JSON-LD: ${jsonLdCount}; microdata: ${microdataCount}; RDFa/property: ${rdfaCount}`,
    recommendation: "Add relevant schema markup only when it accurately represents the page content."
  });

  addCheck(checks, {
    id: "social-tags",
    category: "Enhancements",
    label: "Social sharing tags exist",
    status: ogTags > 0 || twitterTags > 0 ? "pass" : "warn",
    weight: 2,
    evidence: `Open Graph tags: ${ogTags}; Twitter tags: ${twitterTags}`,
    recommendation: "Add OG/Twitter tags for cleaner sharing previews."
  });

  addCheck(checks, {
    id: "load-time-basic",
    category: "Performance",
    label: "Basic HTML response is reasonably fast",
    status: loadTimeMs <= 3000 ? "pass" : loadTimeMs <= 6000 ? "warn" : "fail",
    weight: 4,
    evidence: `Fetch time: ${loadTimeMs} ms; HTML size: ${htmlBytes} bytes`,
    recommendation: "Optimize server response and HTML payload. This is not a Core Web Vitals field-data score."
  });

  if (keyword && typeof keyword === "string" && keyword.trim()) {
    const kw = keyword.trim().slice(0, 120);
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const occurrenceMatches = text.match(new RegExp(escaped, "gi"));
    const keywordSignals = {
      inTitle: includesKeyword(title, kw),
      inMetaDescription: includesKeyword(metaDescription, kw),
      inH1: h1s.some((h) => includesKeyword(h, kw)),
      inBody: includesKeyword(text, kw),
      occurrences: occurrenceMatches ? occurrenceMatches.length : 0
    };

    addCheck(checks, {
      id: "keyword-placement",
      category: "Content",
      label: "Target keyword appears in key page areas",
      status: keywordSignals.inTitle && keywordSignals.inH1 && keywordSignals.inBody ? "pass" : "warn",
      weight: 4,
      evidence: `Keyword: \"${kw}\"; title=${keywordSignals.inTitle}; meta=${keywordSignals.inMetaDescription}; h1=${keywordSignals.inH1}; body=${keywordSignals.inBody}; occurrences=${keywordSignals.occurrences}`,
      recommendation: "Use the target keyword naturally where it helps users understand the page. Avoid stuffing."
    });
  }

  const issues = checks.filter((c) => c.status !== "pass");

  return {
    checkedAt: new Date().toISOString(),
    inputUrl: url,
    finalUrl: pageUrl,
    score: scoreFromChecks(checks),
    status,
    ok,
    contentType,
    loadTimeMs,
    htmlBytes,
    redirects,
    summary: {
      title,
      titleLength,
      metaDescription,
      metaDescriptionLength: metaDescription.length,
      h1Count: h1s.length,
      h1s,
      headingCount: headings.length,
      wordCount,
      imageCount: imageItems.length,
      imagesWithoutAlt,
      internalLinkCount: internalLinks.length,
      externalLinkCount: externalLinks.length,
      canonical,
      robotsMeta,
      viewport,
      lang,
      charset,
      structuredData: { jsonLdCount, microdataCount, rdfaCount },
      socialTags: { ogTags, twitterTags }
    },
    checks,
    issues,
    samples: {
      headings: headings.slice(0, 20),
      internalLinks: internalLinks.slice(0, 20),
      externalLinks: externalLinks.slice(0, 20),
      imagesMissingAlt: imageItems.filter((img) => !img.alt).slice(0, 20)
    },
    purity: PURE_DATA_POLICY,
    dataPolicy: "Pure on-page/content data only: target HTML plus same-origin robots.txt/sitemap.xml. No backlink, traffic, ranking, keyword volume, DA/PA, or third-party SEO database data is used."
  };
}

async function checkRobotsAndSitemap(finalUrl) {
  const origin = new URL(finalUrl).origin;
  const results = {
    robotsTxt: { checked: `${origin}/robots.txt`, exists: false, status: null, sitemapHints: [] },
    sitemapXml: { checked: `${origin}/sitemap.xml`, exists: false, status: null }
  };

  try {
    const robots = await fetchWithRedirects(`${origin}/robots.txt`);
    results.robotsTxt.status = robots.status;
    results.robotsTxt.exists = robots.ok && /text|plain|html|xml/i.test(robots.contentType || "");
    results.robotsTxt.sitemapHints = robots.html
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^sitemap\s*:/i.test(line))
      .slice(0, 10);
  } catch (error) {
    results.robotsTxt.error = error.message;
  }

  try {
    const sitemap = await fetchWithRedirects(`${origin}/sitemap.xml`);
    results.sitemapXml.status = sitemap.status;
    results.sitemapXml.exists = sitemap.ok && /xml|text|html/i.test(sitemap.contentType || "");
  } catch (error) {
    results.sitemapXml.error = error.message;
  }

  return results;
}

export async function checkOnPageSeo({ url, keyword = "" }) {
  const normalized = normalizeInputUrl(url).toString();
  const fetched = await fetchWithRedirects(normalized);
  const report = analyzePage({ url: normalized, keyword, ...fetched });
  report.siteFiles = await checkRobotsAndSitemap(report.finalUrl);

  report.checks.push({
    id: "robots-txt",
    category: "Crawlability",
    label: "robots.txt is reachable",
    status: report.siteFiles.robotsTxt.exists ? "pass" : "warn",
    weight: 2,
    evidence: `Checked: ${report.siteFiles.robotsTxt.checked}; status: ${report.siteFiles.robotsTxt.status || "not available"}`,
    recommendation: "Use robots.txt to guide crawlers when needed."
  });

  report.checks.push({
    id: "sitemap-xml",
    category: "Crawlability",
    label: "sitemap.xml is reachable or declared",
    status: report.siteFiles.sitemapXml.exists || report.siteFiles.robotsTxt.sitemapHints.length > 0 ? "pass" : "warn",
    weight: 2,
    evidence: `Checked: ${report.siteFiles.sitemapXml.checked}; status: ${report.siteFiles.sitemapXml.status || "not available"}; robots sitemap hints: ${report.siteFiles.robotsTxt.sitemapHints.length}`,
    recommendation: "Provide a sitemap for sites with multiple pages or changing content."
  });

  report.score = scoreFromChecks(report.checks);
  report.issues = report.checks.filter((c) => c.status !== "pass");

  return report;
}
