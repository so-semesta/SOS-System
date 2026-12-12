import { GoogleGenAI, Type } from "@google/genai";

export const COMPETITION_FIELDS = [
  "IPA",
  "IPS",
  "Matematika",
  "Astronomi",
  "Geografi",
  "Fisika",
  "Biologi",
  "Kimia",
  "Kebumian",
  "Ekonomi",
  "Informatika",
  "Logika",
] as const;

export interface ParsedInstagramUrl {
  postType: "p" | "reel" | "tv";
  shortcode: string;
  normalizedUrl: string;
}

export interface InstagramScrapeResult {
  imageBase64: string;
  imageMimeType: string;
  imageSourceUrl: string;
  caption: string;
  author: string;
  sourceUrl: string;
  warnings: string[];
}

export interface ExtractedCompetitionData {
  title: string;
  field: string[];
  type: "Daring" | "Luring" | "Hybrid";
  registrationDeadline: string;
  fee: number;
  location: string;
  guidebookUrl: string;
  description: string;
  rounds: Array<{ name: string; date: string }>;
}

const FB_CRAWLER_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const WA_CRAWLER_UA = "WhatsApp/2.23.20.0";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function parseInstagramUrl(rawUrl: string): ParsedInstagramUrl | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  if (host !== "instagram.com" && host !== "instagr.am") {
    return null;
  }

  // Match /p/{code}, /reel/{code}, /reels/{code}, /tv/{code}, or /{username}/p/{code}
  const match = parsed.pathname.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,35})(?:\/|$)/i);
  if (!match) {
    return null;
  }

  const rawType = match[1].toLowerCase();
  const postType: "p" | "reel" | "tv" = rawType === "reels" ? "reel" : (rawType as "p" | "reel" | "tv");
  const shortcode = match[2];

  return {
    postType,
    shortcode,
    normalizedUrl: `https://www.instagram.com/${postType}/${shortcode}/`,
  };
}

function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function extractMetaContent(html: string, attrName: "property" | "name", attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]*${attrName}=["']${escaped}["'][^>]*content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${escaped}["']`, "i"),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      return decodeHtmlEntities(m[1]).trim();
    }
  }
  return "";
}

function cleanInstagramMetaCaption(rawMeta: string): { author: string; caption: string } {
  const text = rawMeta.trim();
  if (!text) return { author: "", caption: "" };

  // Pattern: "237K likes, 1,125 comments - natgeo on/pada June 2, 2026: "Caption...""
  const statsMatch = text.match(
    /^[\d.,KMkmb]+\s+(?:likes?|suka),\s+[\d.,KMkmb]+\s+(?:comments?|komentar)\s*[-–]\s*([^\n:]+?)\s+(?:on|pada)\s+[^:]+:\s*["“]([\s\S]*)["”]\.?\s*$/i
  );
  if (statsMatch) {
    return {
      author: statsMatch[1].trim(),
      caption: statsMatch[2].trim(),
    };
  }

  // Pattern: "National Geographic on/di Instagram: "Caption...""
  const onIgMatch = text.match(/^(.+?)\s+(?:on|di)\s+Instagram:\s*["“]([\s\S]*)["”]\.?\s*$/i);
  if (onIgMatch) {
    return {
      author: onIgMatch[1].trim(),
      caption: onIgMatch[2].trim(),
    };
  }

  if (/^Instagram$/i.test(text) || /^Login\s*[•·-]\s*Instagram$/i.test(text)) {
    return { author: "", caption: "" };
  }

  return { author: "", caption: text };
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadImageAsBase64(
  imageUrl: string
): Promise<{ base64: string; mimeType: string; finalUrl: string } | null> {
  try {
    const resp = await fetchWithTimeout(
      imageUrl,
      {
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
          Referer: "https://www.instagram.com/",
        },
        redirect: "follow",
      },
      12000
    );

    if (!resp.ok) return null;
    const contentType = (resp.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) return null;

    const arrBuf = await resp.arrayBuffer();
    const buf = Buffer.from(arrBuf);
    if (buf.length < 1500 || buf.length > 8 * 1024 * 1024) {
      return null;
    }

    return {
      base64: `data:${contentType};base64,${buf.toString("base64")}`,
      mimeType: contentType,
      finalUrl: resp.url || imageUrl,
    };
  } catch {
    return null;
  }
}

export async function scrapeInstagramPost(parsed: ParsedInstagramUrl): Promise<InstagramScrapeResult> {
  const warnings: string[] = [];
  let caption = "";
  let author = "";
  const candidateImageUrls: string[] = [];

  // Primary direct media redirect (returns uncropped 1080px poster when accessible)
  candidateImageUrls.push(`https://www.instagram.com/p/${parsed.shortcode}/media/?size=l`);

  // Fetch post HTML using Social Crawler UAs to retrieve full og:image + caption metadata
  const htmlTargets = Array.from(
    new Set([parsed.normalizedUrl, `https://www.instagram.com/p/${parsed.shortcode}/`])
  );
  const crawlerUAs = [FB_CRAWLER_UA, WA_CRAWLER_UA];

  for (const targetUrl of htmlTargets) {
    if (caption && candidateImageUrls.length > 1) break;

    for (const ua of crawlerUAs) {
      try {
        const resp = await fetchWithTimeout(
          targetUrl,
          {
            headers: {
              "User-Agent": ua,
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
            },
            redirect: "follow",
          },
          12000
        );

        if (!resp.ok) continue;
        const html = await resp.text();
        if (!html || html.length < 500) continue;

        const metaCandidates = [
          extractMetaContent(html, "name", "description"),
          extractMetaContent(html, "property", "og:description"),
          extractMetaContent(html, "property", "og:title"),
        ].filter(Boolean);

        for (const rawMeta of metaCandidates) {
          const cleaned = cleanInstagramMetaCaption(rawMeta);
          if (cleaned.author && !author) {
            author = cleaned.author;
          }
          if (cleaned.caption && cleaned.caption.length > caption.length) {
            caption = cleaned.caption;
          }
        }

        const ogImg = extractMetaContent(html, "property", "og:image");
        if (ogImg && !candidateImageUrls.includes(ogImg)) {
          candidateImageUrls.push(ogImg);
        }
        const twImg = extractMetaContent(html, "name", "twitter:image");
        if (twImg && !candidateImageUrls.includes(twImg)) {
          candidateImageUrls.push(twImg);
        }

        if (caption) break;
      } catch {
        // try next UA / URL
      }
    }
  }

  // Fallback / enrichment: Embed captioned endpoint (often contains post media images & caption div)
  try {
    const embedResp = await fetchWithTimeout(
      `https://www.instagram.com/p/${parsed.shortcode}/embed/captioned/`,
      {
        headers: {
          "User-Agent": FB_CRAWLER_UA,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
        },
        redirect: "follow",
      },
      12000
    );

    if (embedResp.ok) {
      const embedHtml = await embedResp.text();

      const imgMatches = [...embedHtml.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)]
        .map((m) => decodeHtmlEntities(m[1]).trim())
        .filter((src) => {
          if (!/^https?:\/\//i.test(src)) return false;
          if (!src.includes("cdninstagram") && !src.includes("scontent") && !src.includes("fbcdn")) return false;
          // Exclude small circular profile avatars (usually t51.82787-19 or s150x150)
          if (src.includes("s150x150") || src.includes("s100x100") || src.includes("-19/")) return false;
          return true;
        });

      for (const src of imgMatches) {
        if (!candidateImageUrls.includes(src)) {
          candidateImageUrls.push(src);
        }
      }

      if (!caption) {
        const capDiv = embedHtml.match(/<div[^>]*class=["'][^"']*Caption[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
        if (capDiv) {
          const stripped = decodeHtmlEntities(capDiv.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " "))
            .replace(/\s+\n/g, "\n")
            .replace(/[ \t]{2,}/g, " ")
            .trim();
          if (stripped.length > caption.length) {
            caption = stripped;
          }
        }
      }
    }
  } catch {
    // non-fatal
  }

  // Download the best available image into Base64
  let imageBase64 = "";
  let imageMimeType = "image/jpeg";
  let imageSourceUrl = "";

  for (const imgUrl of candidateImageUrls) {
    const downloaded = await downloadImageAsBase64(imgUrl);
    if (downloaded) {
      imageBase64 = downloaded.base64;
      imageMimeType = downloaded.mimeType;
      imageSourceUrl = downloaded.finalUrl;
      break;
    }
  }

  if (!imageBase64) {
    warnings.push("Gambar poster dari link Instagram tidak dapat diunduh otomatis (kemungkinan video reel/akun dibatasi).");
  }
  if (!caption) {
    warnings.push("Caption postingan tidak terlihat oleh server (kemungkinan dibatasi oleh Instagram).");
  }

  return {
    imageBase64,
    imageMimeType,
    imageSourceUrl,
    caption,
    author,
    sourceUrl: parsed.normalizedUrl,
    warnings,
  };
}

function getCandidateGeminiKeys(): string[] {
  const candidateKeys = [
    process.env.CUSTOM_GEMINI_KEY,
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
  ]
    .filter(Boolean)
    .map((k) => k!.trim());

  return Array.from(new Set(candidateKeys));
}

function getCurrentWibDateString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function mapGeminiError(err: any): { statusCode: number; errorCode: string; errorMessage: string } {
  const rawMessage = err?.message || String(err);
  let errorMessage = rawMessage;
  let statusCode = 500;
  let errorCode = "GENERAL_ERROR";

  console.warn("[Gemini API Provider Notice]:", rawMessage);

  if (errorMessage.includes("denied access") || errorMessage.includes("Your project has been denied access")) {
    statusCode = 403;
    errorCode = "PROJECT_DENIED_ACCESS";
    errorMessage =
      "Proyek Google AI Studio pada API Key ini sedang dibatasi (Error 403: Project denied access). Silakan periksa API Key di panel Settings > Secrets, atau gunakan tombol 'Isi Manual via AI Lain'.";
  } else if (errorMessage.includes("prepayment credits are depleted") || errorMessage.includes("402")) {
    statusCode = 402;
    errorCode = "CREDITS_DEPLETED";
    errorMessage =
      "Saldo kredit API Key Gemini (Prepay) telah habis. Silakan perbarui GEMINI_API_KEY dengan API Key aktif di Settings > Secrets, atau gunakan tombol 'Isi Manual via AI Lain'.";
  } else if (errorMessage.includes("leaked") || errorMessage.includes("reported as leaked")) {
    statusCode = 403;
    errorCode = "KEY_LEAKED";
    errorMessage =
      "API Key Gemini lama terindikasi bocor. Silakan perbarui GEMINI_API_KEY dengan API Key baru di Settings > Secrets.";
  } else if (errorMessage.includes("429") || errorMessage.includes("RESOURCE_EXHAUSTED") || errorMessage.includes("Quota")) {
    statusCode = 429;
    errorCode = "RATE_LIMITED";
    errorMessage =
      "Batas kuota API Gemini tercapai (Error 429). Silakan coba lagi beberapa saat atau gunakan 'Isi Manual via AI Lain'.";
  } else if (
    errorMessage.includes("API key not valid") ||
    errorMessage.includes("API_KEY_INVALID") ||
    errorMessage.includes("UNAUTHENTICATED")
  ) {
    statusCode = 401;
    errorCode = "INVALID_KEY";
    errorMessage = "API Key Gemini tidak valid atau belum aktif. Pastikan GEMINI_API_KEY terpasang dengan benar di Secrets.";
  } else if (errorMessage.includes("404") || errorMessage.includes("NOT_FOUND")) {
    statusCode = 404;
    errorCode = "MODEL_NOT_FOUND";
    errorMessage = "Model AI tidak ditemukan atau belum didukung pada endpoint ini.";
  }

  return { statusCode, errorCode, errorMessage };
}

export async function analyzeCompetitionWithGemini(input: {
  imageBase64?: string;
  imageMimeType?: string;
  caption?: string;
  author?: string;
  sourceUrl?: string;
}): Promise<ExtractedCompetitionData> {
  const uniqueKeys = getCandidateGeminiKeys();
  if (uniqueKeys.length === 0) {
    const noKeyErr: any = new Error(
      "API Key Gemini belum diset. Silakan pastikan GEMINI_API_KEY aktif di panel Secrets."
    );
    noKeyErr.code = "NO_KEY";
    noKeyErr.statusCode = 500;
    throw noKeyErr;
  }

  const parts: Array<any> = [];

  if (input.imageBase64 && input.imageBase64.trim().length > 20) {
    const cleanBase64 = input.imageBase64.includes(",")
      ? input.imageBase64.split(",")[1].trim()
      : input.imageBase64.trim();
    parts.push({
      inlineData: {
        data: cleanBase64,
        mimeType: input.imageMimeType || "image/jpeg",
      },
    });
  }

  const todayWib = getCurrentWibDateString();
  const contextLines: string[] = [
    `Tanggal hari ini (WIB): ${todayWib}. Gunakan tahun yang relevan jika tanggal di poster/caption tidak mencantumkan tahun.`,
    "Ekstrak informasi kompetisi/lomba dari gambar poster dan/atau caption Instagram di bawah ini secara akurat.",
    "Aturan penting:",
    "1. Hanya pilih `field` dari daftar yang diizinkan sesuai mata pelajaran/bidang lomba di poster/caption.",
    "2. Semua tanggal (`registrationDeadline` dan `rounds[].date`) wajib format YYYY-MM-DD (atau string kosong \"\" jika benar-benar tidak tercantum).",
    "3. Jika biaya tertulis gratis/free, isi `fee` dengan 0. Jika berbayar dengan beberapa gelombang, ambil biaya reguler/paling umum dalam angka Rupiah murni.",
    "4. Jika ada link pendaftaran/juknis/guidebook di caption atau poster (misal bit.ly, linktr.ee, s.id, forms.gle, atau website resmi), masukkan ke `guidebookUrl` (lengkapi https:// bila perlu).",
    "5. Pada `rounds`, ekstrak semua tahapan (misal Pendaftaran, Penyisihan, Semifinal, Final). Jika hanya ada tanggal pelaksanaan utama, buat 1 babak 'Pelaksanaan Lomba'.",
    "6. Balas HANYA JSON mentah tanpa markdown backticks.",
  ];

  if (input.author) {
    contextLines.push(`\nAkun Instagram Pengunggah: ${input.author}`);
  }
  if (input.sourceUrl) {
    contextLines.push(`URL Sumber: ${input.sourceUrl}`);
  }
  if (input.caption && input.caption.trim()) {
    contextLines.push(`\n=== CAPTION INSTAGRAM ===\n${input.caption.trim()}\n=== AKHIR CAPTION ===`);
  }

  parts.push({ text: contextLines.join("\n") });

  let lastError: any = null;
  let parsedData: ExtractedCompetitionData | null = null;

  for (const apiKey of uniqueKeys) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const aiResponse = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: "Nama kompetisi atau lomba" },
              field: {
                type: Type.ARRAY,
                description:
                  "Bidang/mata pelajaran lomba. Pilih SATU ATAU LEBIH dari daftar: IPA, IPS, Matematika, Astronomi, Geografi, Fisika, Biologi, Kimia, Kebumian, Ekonomi, Informatika, Logika.",
                items: {
                  type: Type.STRING,
                  enum: [...COMPETITION_FIELDS],
                },
              },
              type: {
                type: Type.STRING,
                description: "Apakah Daring, Luring, atau Hybrid?",
                enum: ["Daring", "Luring", "Hybrid"],
              },
              registrationDeadline: {
                type: Type.STRING,
                description: "Batas waktu pendaftaran. Format: YYYY-MM-DD, atau string kosong jika tidak tercantum",
              },
              fee: {
                type: Type.NUMBER,
                description: "Biaya pendaftaran dalam angka (Rupiah), jika gratis isi 0",
              },
              location: {
                type: Type.STRING,
                description: "Lokasi lomba atau nama institusi/platform penyelenggara",
              },
              guidebookUrl: {
                type: Type.STRING,
                description: "URL pendaftaran, guidebook, atau juknis dari poster/caption (opsional)",
              },
              description: {
                type: Type.STRING,
                description: "Rangkuman singkat tentang jenjang peserta, syarat, hadiah, dan info penting lomba",
              },
              rounds: {
                type: Type.ARRAY,
                description: "Jadwal/babak perlombaan (misal Penyisihan, Semifinal, Final)",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING, description: "Nama babak" },
                    date: {
                      type: Type.STRING,
                      description: "Tanggal pelaksanaan babak ini. Format: YYYY-MM-DD (atau kosong jika belum diumumkan)",
                    },
                  },
                },
              },
            },
            required: ["title", "field", "type", "registrationDeadline", "fee", "rounds"],
          },
        },
      });

      const jsonText = aiResponse.text || "{}";
      const cleanJsonString = jsonText.replace(/```json/gi, "").replace(/```/g, "").trim();
      parsedData = JSON.parse(cleanJsonString) as ExtractedCompetitionData;
      break;
    } catch (err: any) {
      lastError = err;
      console.warn(`[Gemini API key ${apiKey.substring(0, 8)}... Notice]:`, err?.message?.substring(0, 120));
    }
  }

  if (!parsedData) {
    throw lastError || new Error("Gagal menganalisis data lomba menggunakan AI.");
  }

  return normalizeExtractedData(parsedData);
}

function normalizeDateIso(val: unknown): string {
  const s = String(val || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefix) return isoPrefix[1];
  return "";
}

function normalizeUrlValue(val: unknown): string {
  const s = String(val || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s)) return `https://${s}`;
  return "";
}

function normalizeExtractedData(raw: any): ExtractedCompetitionData {
  const allowedSet = new Set<string>(COMPETITION_FIELDS);
  const rawFields = Array.isArray(raw?.field)
    ? raw.field
    : typeof raw?.field === "string"
    ? [raw.field]
    : [];
  const validFields = rawFields.filter((f: string) => allowedSet.has(f));

  const compType: "Daring" | "Luring" | "Hybrid" =
    raw?.type === "Luring" ? "Luring" : raw?.type === "Hybrid" ? "Hybrid" : "Daring";

  const rawRounds = Array.isArray(raw?.rounds) ? raw.rounds : [];
  const rounds = rawRounds
    .map((r: any) => ({
      name: String(r?.name || "").trim(),
      date: normalizeDateIso(r?.date),
    }))
    .filter((r: { name: string; date: string }) => r.name || r.date);

  return {
    title: String(raw?.title || "").trim(),
    field: validFields,
    type: compType,
    registrationDeadline: normalizeDateIso(raw?.registrationDeadline),
    fee: Number.isFinite(Number(raw?.fee)) && Number(raw?.fee) >= 0 ? Number(raw.fee) : 0,
    location: String(raw?.location || "").trim(),
    guidebookUrl: normalizeUrlValue(raw?.guidebookUrl),
    description: String(raw?.description || "").trim(),
    rounds,
  };
}
