import type { NextApiRequest, NextApiResponse } from "next";
import { rangeFromIncoming, writeMediaResponse } from "@/lib/serve-media";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const bucket = Array.isArray(req.query.bucket) ? req.query.bucket[0] : req.query.bucket;
  const key = req.query.key;
  if (!bucket || !key) {
    res.status(404).end("Not found");
    return;
  }
  await writeMediaResponse({
    method: req.method || "GET",
    bucket,
    key,
    exp: req.query.exp,
    sig: req.query.sig,
    downloadName: req.query.dl,
    rangeHeader: rangeFromIncoming(req),
    res,
  });
}
