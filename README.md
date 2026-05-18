# Pure On-Page SEO Checker

A GitHub + Vercel ready, 100% API-free **pure on-page/content SEO checker**.

This tool checks only data that can be verified from the target website/page itself.

## Pure data sources

- target URL HTTP response
- target page final HTML
- visible text extracted from the target HTML
- meta tags, headings, links, images, canonical, robots meta, social tags, and structured data inside the HTML
- same-origin `/robots.txt`
- same-origin `/sitemap.xml`

## No off-page or third-party SEO data

This project intentionally does **not** check or estimate:

- backlinks
- referring domains
- Domain Authority / Page Authority
- spam score
- Google ranking
- estimated traffic
- search volume
- keyword difficulty
- competitor backlink/off-page data
- Google Search Console data
- third-party SEO database metrics

## Features

### Content / on-page checks

- title tag exists
- title length usability
- meta description exists
- meta description length usability
- H1 exists
- H1 count
- heading hierarchy
- visible word count
- optional target keyword placement in title/meta/H1/body

### Technical / crawlability checks

- HTTP status
- HTTPS
- canonical tag
- robots meta noindex detection
- viewport meta
- HTML lang
- charset
- basic HTML fetch time
- HTML size
- redirect chain
- robots.txt reachability
- sitemap.xml reachability or declaration in robots.txt

### Image / link / enhancement checks

- image alt text
- lazy loading presence
- internal links
- empty anchor text
- external link count found on the page only
- JSON-LD / microdata / RDFa presence
- Open Graph / Twitter tags

## GitHub + Vercel deploy

Read [`DEPLOY_GITHUB_VERCEL.md`](./DEPLOY_GITHUB_VERCEL.md).

Recommended Vercel settings:

```text
Framework Preset: Other
Root Directory: ./
Install Command: npm ci
Build Command: npm run build
Output Directory: leave empty
Environment Variables: none required
```

## API

### `POST /api/check`

```bash
curl -X POST https://your-vercel-domain.vercel.app/api/check \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com","keyword":"example"}'
```

### `GET /api/health`

Returns project health and purity policy.

## Purity protection

The Vercel build command runs:

```bash
npm test
```

That test includes:

- JavaScript syntax check
- purity guard
- smoke test using local fixture HTML

The purity guard is designed to fail if excluded off-page/deep metrics are added to the active check list.

## Security notes

The crawler has basic SSRF protection:

- only `http` and `https` URLs are allowed
- localhost/private IP ranges are blocked
- DNS results are checked before fetch
- redirects are limited
- request timeout is enforced
- maximum HTML response size is limited

## Accuracy note

This is pure on-page/content SEO. It is accurate for data found in the fetched page and same-origin public files. It does not claim Google ranking, backlink, keyword volume, traffic, or real-user Core Web Vitals accuracy because those require external/search-engine or third-party datasets.
