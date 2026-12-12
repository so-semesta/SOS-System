import { GoogleGenAI, Type } from "@google/genai";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "10mb",
    },
  },
};

const COMPETITION_FIELDS = [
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

const FB_CRAWLER_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const WA_CRAWLER_UA = "WhatsApp/2.23.20.0";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function parseInstagramUrl(rawUrl: string) {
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
  if (host !== "instagram.com" && host !== "instagr.am") return null;

  const match = parsed.pathname.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,35})(?:\/|$)/i);
  if (!match) return null;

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
    if (m?.[1]) return decodeHtmlEntities(m[1]).trim();
  }
  return "";
}

function cleanInstagramMetaCaption(rawMeta: string): { author: string; caption: string } {
  const text = rawMeta.trim();
  if (!text) return { author: "", caption: "" };

  const statsMatch = text.match(
    /^[\d.,KMkmb]+\s+(?:likes?|suka),\s+[\d.,KMkmb]+\s+(?:comments?|komentar)\s*[-–]\s*([^\n:]+?)\s+(?:on|pada)\s+[^:]+:\s*["“]([\s\S]*)["”]\.?\s*$/i
  );
  if (statsMatch) return { author: statsMatch[1].trim(), caption: statsMatch[2].trim() };

  const onIgMatch = text.match(/^(.+?)\s+(?:on|di)\s+Instagram:\s*["“]([\s\S]*)["”]\.?\s*$/i);
  if (onIgMatch) return { author: onIgMatch[1].trim(), caption: onIgMatch[2].trim() };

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

async function downloadImageAsBase64(imageUrl: string) {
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

    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 1500 || buf.length > 8 * 1024 * 1024) return null;
    return {
      base64: `data:${contentType};base64,${buf.toString("base64")}`,
      mimeType: contentType,
      finalUrl: resp.url || imageUrl,
    };
  } catch {
    return null;
  }
}

function normalizeDateIso(val: unknown): string {
  const s = String(val || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return isoPrefix ? isoPrefix[1] : "";
}

function normalizeUrlValue(val: unknown): string {
  const s = String(val || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s)) return `https://${s}`;
  return "";
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const { instagramUrl, captionOverride, fallbackImageBase64 } = req.body || {};
    const parsed = parseInstagramUrl(instagramUrl);

    if (!parsed) {
      return res.status(400).json({
        error:
          "Link Instagram tidak valid. Gunakan link postingan atau reel spesifik (contoh: https://www.instagram.com/p/xxxx/ atau /reel/xxxx/).",
        code: "INVALID_INSTAGRAM_URL",
      });
    }

    let caption = "";
    let author = "";
    const warnings: string[] = [];
    const candidateImageUrls: string[] = [`https://www.instagram.com/p/${parsed.shortcode}/media/?size=l`];

    const htmlTargets = Array.from(
      new Set([parsed.normalizedUrl, `https://www.instagram.com/p/${parsed.shortcode}/`])
    );

    for (const targetUrl of htmlTargets) {
      if (caption && candidateImageUrls.length > 1) break;
      for (const ua of [FB_CRAWLER_UA, WA_CRAWLER_UA]) {
        try {
          const r = await fetchWithTimeout(targetUrl, {
            headers: {
              "User-Agent": ua,
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
            },
            redirect: "follow",
          });
          if (!r.ok) continue;
          const html = await r.text();
          if (!html || html.length < 500) continue;

          for (const rawMeta of [
            extractMetaContent(html, "name", "description"),
            extractMetaContent(html, "property", "og:description"),
            extractMetaContent(html, "property", "og:title"),
          ].filter(Boolean)) {
            const cleaned = cleanInstagramMetaCaption(rawMeta);
            if (cleaned.author && !author) author = cleaned.author;
            if (cleaned.caption && cleaned.caption.length > caption.length) caption = cleaned.caption;
          }

          const ogImg = extractMetaContent(html, "property", "og:image");
          if (ogImg && !candidateImageUrls.includes(ogImg)) candidateImageUrls.push(ogImg);
          const twImg = extractMetaContent(html, "name", "twitter:image");
          if (twImg && !candidateImageUrls.includes(twImg)) candidateImageUrls.push(twImg);

          if (caption) break;
        } catch {
          // continue
        }
      }
    }

    try {
      const embedResp = await fetchWithTimeout(`https://www.instagram.com/p/${parsed.shortcode}/embed/captioned/`, {
        headers: { "User-Agent": FB_CRAWLER_UA, Accept: "text/html,application/xhtml+xml" },
        redirect: "follow",
      });
      if (embedResp.ok) {
        const embedHtml = await embedResp.text();
        const imgMatches = [...embedHtml.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)]
          .map((m) => decodeHtmlEntities(m[1]).trim())
          .filter(
            (src) =>
              /^https?:\/\//i.test(src) &&
              (src.includes("cdninstagram") || src.includes("scontent") || src.includes("fbcdn")) &&
              !src.includes("s150x150") &&
              !src.includes("s100x100") &&
              !src.includes("-19/")
          );
        for (const src of imgMatches) {
          if (!candidateImageUrls.includes(src)) candidateImageUrls.push(src);
        }
        if (!caption) {
          const capDiv = embedHtml.match(/<div[^>]*class=["'][^"']*Caption[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
          if (capDiv) {
            const stripped = decodeHtmlEntities(capDiv.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " "))
              .replace(/\s+\n/g, "\n")
              .replace(/[ \t]{2,}/g, " ")
              .trim();
            if (stripped.length > caption.length) caption = stripped;
          }
        }
      }
    } catch {
      // non-fatal
    }

    let imageBase64 = "";
    let imageMimeType = "image/jpeg";
    for (const imgUrl of candidateImageUrls) {
      const dl = await downloadImageAsBase64(imgUrl);
      if (dl) {
        imageBase64 = dl.base64;
        imageMimeType = dl.mimeType;
        break;
      }
    }

    const manualCaption = typeof captionOverride === "string" ? captionOverride.trim() : "";
    const effectiveCaption = [caption, manualCaption].filter(Boolean).join("\n\n");
    const effectiveImageBase64 =
      imageBase64 ||
      (typeof fallbackImageBase64 === "string" && fallbackImageBase64.startsWith("data:image/")
        ? fallbackImageBase64
        : "");

    if (!effectiveImageBase64) {
      warnings.push("Gambar poster dari link Instagram tidak dapat diunduh otomatis (kemungkinan reel/akun dibatasi).");
    }
    if (!effectiveCaption) {
      warnings.push("Caption postingan tidak terbaca otomatis.");
    }

    if (!effectiveImageBase64 && !effectiveCaption) {
      return res.status(422).json({
        code: "IG_EXTRACTION_BLOCKED",
        error:
          "Instagram membatasi akses otomatis ke postingan ini (akun privat atau butuh login). Silakan tempel gambar poster (Ctrl+V) atau tempel caption secara manual di bawah ini agar AI tetap bisa menganalisis.",
      });
    }

    const candidateKeys = [
      process.env.CUSTOM_GEMINI_KEY,
      process.env.GEMINI_API_KEY,
      process.env.GOOGLE_API_KEY,
    ]
      .filter(Boolean)
      .map((k) => k!.trim());
    const uniqueKeys = Array.from(new Set(candidateKeys));

    if (uniqueKeys.length === 0) {
      return res.status(500).json({ error: "GEMINI_API_KEY belum diset di environment variables.", code: "NO_KEY" });
    }

    const parts: any[] = [];
    if (effectiveImageBase64) {
      const cleanB64 = effectiveImageBase64.includes(",")
        ? effectiveImageBase64.split(",")[1].trim()
        : effectiveImageBase64.trim();
      parts.push({ inlineData: { data: cleanB64, mimeType: imageMimeType } });
    }

    const todayWib = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    parts.push({
      text: [
        `Tanggal hari ini (WIB): ${todayWib}. Gunakan tahun yang relevan jika tanggal di poster/caption tidak mencantumkan tahun.`,
        "Ekstrak informasi kompetisi/lomba dari gambar poster dan/atau caption Instagram di bawah ini secara akurat.",
        "Pilih field hanya dari daftar yang diizinkan. Format seluruh tanggal YYYY-MM-DD (atau kosong bila tidak ada). Isi fee 0 jika gratis. Sertakan guidebookUrl jika ada link pendaftaran/juknis.",
        "Balas HANYA JSON mentah.",
        author ? `Akun Instagram Pengunggah: ${author}` : "",
        `URL Sumber: ${parsed.normalizedUrl}`,
        effectiveCaption ? `\n=== CAPTION INSTAGRAM ===\n${effectiveCaption}\n=== AKHIR CAPTION ===` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    });

    let lastError: any = null;
    let parsedJson: any = null;

    for (const apiKey of uniqueKeys) {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { "User-Agent": "aistudio-build" } },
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
                  items: { type: Type.STRING, enum: [...COMPETITION_FIELDS] },
                },
                type: { type: Type.STRING, enum: ["Daring", "Luring", "Hybrid"] },
                registrationDeadline: { type: Type.STRING, description: "Format: YYYY-MM-DD" },
                fee: { type: Type.NUMBER, description: "Biaya pendaftaran dalam angka, 0 jika gratis" },
                location: { type: Type.STRING, description: "Lokasi atau institusi penyelenggara" },
                guidebookUrl: { type: Type.STRING, description: "URL pendaftaran/guidebook jika ada" },
                description: { type: Type.STRING, description: "Rangkuman singkat syarat, jenjang, dan ketentuan" },
                rounds: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      date: { type: Type.STRING, description: "Format: YYYY-MM-DD" },
                    },
                  },
                },
              },
              required: ["title", "field", "type", "registrationDeadline", "fee", "rounds"],
            },
          },
        });

        const jsonText = aiResponse.text || "{}";
        parsedJson = JSON.parse(jsonText.replace(/```json/gi, "").replace(/```/g, "").trim());
        break;
      } catch (err: any) {
        lastError = err;
        console.warn(`[Vercel Gemini key ${apiKey.substring(0, 8)}... Notice]:`, err?.message?.substring(0, 120));
      }
    }

    if (!parsedJson) {
      throw lastError || new Error("Gagal menganalisis data lomba menggunakan AI.");
    }
    const allowedSet = new Set<string>(COMPETITION_FIELDS);

    const extracted = {
      title: String(parsedJson?.title || "").trim(),
      field: (Array.isArray(parsedJson?.field) ? parsedJson.field : []).filter((f: string) => allowedSet.has(f)),
      type: parsedJson?.type === "Luring" ? "Luring" : parsedJson?.type === "Hybrid" ? "Hybrid" : "Daring",
      registrationDeadline: normalizeDateIso(parsedJson?.registrationDeadline),
      fee: Number.isFinite(Number(parsedJson?.fee)) && Number(parsedJson?.fee) >= 0 ? Number(parsedJson.fee) : 0,
      location: String(parsedJson?.location || "").trim(),
      guidebookUrl: normalizeUrlValue(parsedJson?.guidebookUrl),
      description: String(parsedJson?.description || "").trim(),
      rounds: (Array.isArray(parsedJson?.rounds) ? parsedJson.rounds : [])
        .map((r: any) => ({ name: String(r?.name || "").trim(), date: normalizeDateIso(r?.date) }))
        .filter((r: { name: string; date: string }) => r.name || r.date),
    };

    return res.status(200).json({
      sourceUrl: parsed.normalizedUrl,
      author,
      caption: effectiveCaption,
      posterBase64: effectiveImageBase64,
      warnings,
      extracted,
    });
  } catch (err: any) {
    const rawMessage = err?.message || String(err);
    console.warn("[Instagram Extract Notice]:", rawMessage);

    let statusCode = 500;
    let errorCode = "GENERAL_ERROR";
    let errorMessage = rawMessage;

    if (errorMessage.includes("denied access")) {
      statusCode = 403;
      errorCode = "PROJECT_DENIED_ACCESS";
    } else if (errorMessage.includes("prepayment credits are depleted") || errorMessage.includes("402")) {
      statusCode = 402;
      errorCode = "CREDITS_DEPLETED";
    } else if (errorMessage.includes("429") || errorMessage.includes("RESOURCE_EXHAUSTED")) {
      statusCode = 429;
      errorCode = "RATE_LIMITED";
    }

    return res.status(statusCode).json({ error: errorMessage, code: errorCode });
  }
}
