import { checkOnPageSeo } from "../lib/seo-checker.js";

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.trim()) return JSON.parse(req.body);

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  try {
    const { url, keyword = "" } = await readJsonBody(req);
    const report = await checkOnPageSeo({ url, keyword });
    return res.status(200).json(report);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}
