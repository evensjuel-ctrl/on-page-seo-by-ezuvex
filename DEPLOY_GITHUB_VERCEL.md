# GitHub to Vercel Deploy Guide

This project is prepared for a GitHub repository connected to Vercel.

## What to upload to GitHub

Upload the full project folder, including:

- `api/`
- `lib/`
- `public/`
- `scripts/`
- `.github/workflows/purity-test.yml`
- `.gitignore`
- `package.json`
- `package-lock.json`
- `vercel.json`
- `README.md`

Do **not** upload:

- `node_modules/`
- `.vercel/`
- `.env`

## GitHub web upload method

1. Create a new GitHub repository.
2. Upload all files and folders from this project.
3. Commit to the `main` branch.
4. GitHub Actions will run `npm test` automatically.

## Git command method

```bash
git init
git add .
git commit -m "Initial pure on-page SEO checker"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

## Vercel dashboard deploy

1. Go to Vercel dashboard.
2. Click `Add New` -> `Project`.
3. Import your GitHub repository.
4. Use these settings:

```text
Framework Preset: Other
Root Directory: ./
Install Command: npm ci
Build Command: npm run build
Output Directory: leave empty
Environment Variables: none required
```

5. Deploy.

The build command runs the purity guard before deployment. If someone later adds backlink, ranking, search-volume, DA/PA, or third-party SEO database checks, the purity test is designed to fail.

## After deploy

Open:

```text
https://YOUR-PROJECT.vercel.app
```

Health endpoint:

```text
https://YOUR-PROJECT.vercel.app/api/health
```

SEO checker endpoint:

```bash
curl -X POST https://YOUR-PROJECT.vercel.app/api/check \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com","keyword":"example"}'
```

## Purity scope

This app checks only pure on-page/content data from:

- target URL HTTP response
- target page final HTML
- visible text extracted from HTML
- meta tags, headings, links, images, canonical, robots meta, social tags, structured data
- same-origin `/robots.txt`
- same-origin `/sitemap.xml`

It intentionally excludes:

- backlinks
- referring domains
- DA/PA
- spam score
- Google ranking
- traffic estimate
- search volume
- keyword difficulty
- competitor off-page data
- Google Search Console data
- third-party SEO databases
