import express from "express";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import { tokenRouter } from "./routes/token.js";
import { visualRouter } from "./routes/visual.js";
import { recapRouter } from "./routes/recap.js";
import { liveModel } from "./live-config.js";
import { providerOrder } from "./text-model.js";

const PORT = Number(process.env.API_PORT || 8787);
const HOST = "127.0.0.1"; // private app: localhost only

const app = express();
const desktopSecret = process.env.LIVE_TUTOR_DESKTOP_SECRET;
if (desktopSecret) {
  app.use("/api", (req, res, next) => {
    if (req.get("X-Live-Tutor") !== desktopSecret || (req.get("Origin") && req.get("Origin") !== "http://" + req.get("Host"))) {
      res.sendStatus(403);
      return;
    }
    next();
  });
}
app.use(express.json({ limit: "2mb" })); // long transcripts for the recap
if (desktopSecret) {
  app.post("/api/desktop/key", async (req, res) => {
    const key = req.body?.key;
    if (typeof key !== "string" || !key.trim() || key.length > 512) {
      res.status(400).json({error:"Isi API key Gemini."}); return;
    }
    try {
      await new GoogleGenAI({ apiKey:key, httpOptions:{apiVersion:"v1beta", timeout:15000} }).authTokens.create({ config:{ uses:1 } });
    } catch {
      res.status(400).json({error:"Gemini menolak pemeriksaan token. Periksa API key, koneksi, dan kuota."}); return;
    }
    const result = spawnSync(path.resolve("Live Tutor.exe"), ["--save-key"], {input:key, windowsHide:true, timeout:5000});
    if (result.status !== 0) { res.status(500).json({error:"Windows gagal menyimpan kunci."}); return; }
    process.env.GEMINI_API_KEY = key;
    res.json({ok:true});
  });
  app.use(express.static(path.resolve("dist")));
  process.stdin.resume();
  process.stdin.on("end", () => process.exit(0));
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    model: liveModel(),
    hasKey: Boolean(process.env.GEMINI_API_KEY),
    textModels: providerOrder().map((p) => `${p.name}:${p.model()}`),
  });
});
app.use("/api", tokenRouter);
app.use("/api", visualRouter);
app.use("/api", recapRouter);

const server = app.listen(PORT, HOST, () => {
  const address = server.address();
  if (desktopSecret && address && typeof address !== "string") console.log("READY " + address.port);
  const text = providerOrder().map((p) => `${p.name}:${p.model()}`).join(" → ") || "(tidak ada)";
  console.log(`[server] http://${HOST}:${PORT}  live=${liveModel()}  teks=${text}`);
  if (!process.env.GEMINI_API_KEY) console.warn("[server] GEMINI_API_KEY kosong — isi .env dulu");
});
