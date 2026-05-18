import { PURE_DATA_POLICY, CHECK_IDS } from "../lib/seo-checker.js";

export default function handler(_req, res) {
  res.status(200).json({
    ok: true,
    name: "pure-onpage-seo-checker",
    vercelReady: true,
    externalApiKeysRequired: false,
    thirdPartySeoDatabasesUsed: false,
    checkCount: CHECK_IDS.length,
    purity: PURE_DATA_POLICY
  });
}
