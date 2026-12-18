import { afterEach, describe, expect, it } from "vitest";
import { parseCommons, stripHtml } from "./wikimedia";
import { providerOrder, stripFence } from "./text-model";

describe("stripFence", () => {
  it("removes a code fence", () => {
    expect(stripFence("```mermaid\nflowchart TD\n A-->B\n```")).toBe("flowchart TD\n A-->B");
  });
  it("leaves bare code alone", () => {
    expect(stripFence("sequenceDiagram\n A->>B: hi")).toBe("sequenceDiagram\n A->>B: hi");
  });
});

describe("providerOrder", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("skips providers without a key, keeps order", () => {
    process.env.TEXT_PROVIDERS = "claude,gemini";
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_AUTH_TOKEN;
    delete process.env.CLAUDE_ENABLED;
    process.env.GEMINI_API_KEY = "x";
    expect(providerOrder().map((p) => p.name)).toEqual(["gemini"]);
    process.env.ANTHROPIC_API_KEY = "y";
    expect(providerOrder().map((p) => p.name)).toEqual(["claude", "gemini"]);
    process.env.TEXT_PROVIDERS = "gemini, claude";
    expect(providerOrder().map((p) => p.name)).toEqual(["gemini", "claude"]);
  });
});

describe("Wikimedia parsing", () => {
  it("strips HTML from credits", () => {
    expect(stripHtml('<a href="//x">Jane &amp; Co</a>')).toBe("Jane & Co");
  });

  it("keeps images in search order with attribution, drops non-images", () => {
    const json = {
      query: {
        pages: {
          "2": {
            title: "File:Second.png",
            index: 2,
            imageinfo: [{ thumburl: "https://u/2", thumbwidth: 800, thumbheight: 600, mime: "image/png", descriptionurl: "https://p/2" }],
          },
          "1": {
            title: "File:First.jpg",
            index: 1,
            imageinfo: [
              {
                thumburl: "https://u/1",
                mime: "image/jpeg",
                descriptionurl: "https://p/1",
                extmetadata: { Artist: { value: "<b>Ann</b>" }, LicenseShortName: { value: "CC BY-SA 4.0" } },
              },
            ],
          },
          "3": { title: "File:Talk.pdf", index: 3, imageinfo: [{ thumburl: "https://u/3", mime: "application/pdf" }] },
        },
      },
    };
    const out = parseCommons(json, 3);
    expect(out.map((i) => i.title)).toEqual(["First", "Second"]);
    expect(out[0]).toMatchObject({ author: "Ann", license: "CC BY-SA 4.0", page: "https://p/1" });
    expect(out[1]).toMatchObject({ author: "Unknown", license: "see source" });
  });
});

import { cleanAnimation } from "./routes/visual.js";
import { formatTranscript, parseRecap } from "./routes/recap.js";

describe("cleanAnimation", () => {
  it("drops prose and fences around the document", () => {
    const raw = "Here you go:\n```html\n<!doctype html><html><body><svg></svg></body></html>\n```";
    expect(cleanAnimation(raw)).toBe("<!doctype html><html><body><svg></svg></body></html>");
  });
  it("rejects non-HTML and drawings with nothing to draw on", () => {
    expect(() => cleanAnimation("no html here")).toThrow();
    expect(() => cleanAnimation("<!doctype html><p>hi</p>")).toThrow();
  });
});

describe("recap", () => {
  const good = {
    title: " T ",
    summary: "S",
    confusions: [{ topic: "a", explanation: "b" }, { topic: "", explanation: "x" }],
    questions: [1, 2, 3, 4].map((i) => ({ question: `q${i}`, answer: `a${i}` })),
  };
  it("normalises the model's JSON", () => {
    const r = parseRecap("```json\n" + JSON.stringify(good) + "\n```");
    expect(r.title).toBe("T");
    expect(r.confusions).toEqual([{ topic: "a", explanation: "b" }]);
    expect(r.questions).toHaveLength(3);
  });
  it("throws when the essentials are missing", () => {
    expect(() => parseRecap(JSON.stringify({ ...good, questions: [] }))).toThrow();
    expect(() => parseRecap("not json")).toThrow();
  });
  it("formats the dialogue and keeps the newest part when long", () => {
    const lines = [{ role: "user", text: "hi" }, { role: "ai", text: "hello" }];
    expect(formatTranscript(lines)).toBe("Student: hi\nTutor: hello");
    expect(formatTranscript(lines, 10)).toMatch(/^\[earlier part omitted\]\n.*hello$/s);
  });
});
