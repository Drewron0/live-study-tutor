import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import { buildLiveConfig, liveModel, type SessionOptions } from "../live-config.js";

export const API_VERSION = "v1beta";

export function serverClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY belum diisi di .env");
  return new GoogleGenAI({ apiKey, httpOptions: { apiVersion: API_VERSION } });
}

export async function createLiveToken(opts: SessionOptions) {
  const model = liveModel();
  const config = buildLiveConfig(opts);
  const now = Date.now();
  const token = await serverClient().authTokens.create({
    config: {
      uses: 1,
      expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
      newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
      // Lock model + config (incl. systemInstruction) into the token.
      liveConnectConstraints: { model, config },
      lockAdditionalFields: [],
    },
  });
  if (!token.name) throw new Error("Token kosong dari API");
  return { token: token.name, model, config, apiVersion: API_VERSION };
}

export const tokenRouter = Router();

tokenRouter.post("/token", async (req, res) => {
  const body = (req.body ?? {}) as SessionOptions;
  try {
    res.json(
      await createLiveToken({
        voice: typeof body.voice === "string" ? body.voice : undefined,
        silenceMs: body.silenceMs,
        mode: body.mode,
        resumeHandle: typeof body.resumeHandle === "string" ? body.resumeHandle : undefined,
      }),
    );
  } catch (err) {
    console.error("[token]", err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
