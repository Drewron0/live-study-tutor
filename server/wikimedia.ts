/** Image search on Wikimedia Commons (free licences, attribution required). */

export interface CommonsImage {
  title: string;
  /** Scaled image (about 800 px wide). */
  url: string;
  width: number;
  height: number;
  /** File page on Commons: credit link. */
  page: string;
  author: string;
  license: string;
}

const API = "https://commons.wikimedia.org/w/api.php";
// Wikimedia asks API clients to identify themselves.
const USER_AGENT = "live-study-tutor/0.1 (personal study app)";
const IMAGE_MIME = /^image\/(jpeg|png|gif|webp|svg\+xml)$/;

/** Plain text from the HTML snippets Commons puts in extmetadata. */
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

interface ApiPage {
  title: string;
  index?: number;
  imageinfo?: {
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    descriptionurl?: string;
    mime?: string;
    extmetadata?: Record<string, { value?: string }>;
  }[];
}

export function parseCommons(json: unknown, limit: number): CommonsImage[] {
  const pages = Object.values((json as { query?: { pages?: Record<string, ApiPage> } }).query?.pages ?? {});
  return pages
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((p) => {
      const info = p.imageinfo?.[0];
      if (!info?.thumburl || !info.mime || !IMAGE_MIME.test(info.mime)) return [];
      const meta = info.extmetadata ?? {};
      return [
        {
          title: stripHtml(meta.ObjectName?.value ?? p.title.replace(/^File:/, "").replace(/\.\w+$/, "")),
          url: info.thumburl,
          width: info.thumbwidth ?? 0,
          height: info.thumbheight ?? 0,
          page: info.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`,
          author: stripHtml(meta.Artist?.value ?? "") || "Unknown",
          license: stripHtml(meta.LicenseShortName?.value ?? "") || "see source",
        },
      ];
    })
    .slice(0, limit);
}

export async function searchCommonsImages(query: string, limit = 3): Promise<CommonsImage[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap|drawing`,
    gsrnamespace: "6",
    gsrlimit: String(limit * 3),
    prop: "imageinfo",
    iiprop: "url|mime|extmetadata",
    iiurlwidth: "800",
    iiextmetadatafilter: "ObjectName|Artist|LicenseShortName",
  });
  // Commons search sometimes answers "too busy"; one short retry usually clears it.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}?${params}`, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`Wikimedia HTTP ${res.status}`);
    const json = (await res.json()) as { error?: { code?: string; info?: string } };
    if (!json.error) return parseCommons(json, limit);
    if (attempt >= 1) throw new Error(`Wikimedia: ${json.error.info ?? json.error.code}`);
    await new Promise((r) => setTimeout(r, 800));
  }
}
