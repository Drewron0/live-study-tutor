// Lists Gemini models available to this API key (for picking GEMINI_TEXT_MODEL).
import { serverClient } from "../routes/token.js";
const pager = await serverClient().models.list();
for await (const m of pager) {
  if (m.supportedActions?.includes("generateContent")) console.log(m.name, "|", m.displayName);
}
