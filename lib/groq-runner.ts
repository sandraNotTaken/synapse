import { createGroq } from "@ai-sdk/groq";
import { generateText } from "ai";

export const TEXT_MODEL_CHAIN = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
] as const;

export const VISION_MODEL = "qwen/qwen3.8-27b";

export interface GroqImageInput {
  type: "image";
  image: Buffer;
  mimeType: string;
}

function getGroqClient() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured.");
  }
  return createGroq({ apiKey });
}

/**
 * Converts HTML study notes to clean plain text so tokens aren't wasted on markup tags.
 */
export function stripHtmlToPlainText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<img[^>]*>/gi, " ")
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Splits long text on paragraph boundaries, capped to avoid exceeding Groq TPM limits.
 */
export function splitIntoChunks(
  text: string,
  maxChars = 11000,
  maxChunks = 3
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const paragraphs = clean.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";

  for (const para of paragraphs) {
    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }

    if (current) {
      chunks.push(current);
      if (chunks.length >= maxChunks) return chunks;
      current = "";
    }

    if (para.length <= maxChars) {
      current = para;
    } else {
      // Slice oversized single paragraph on newline or hard boundary
      let offset = 0;
      while (offset < para.length && chunks.length < maxChunks) {
        chunks.push(para.slice(offset, offset + maxChars));
        offset += maxChars;
      }
      if (chunks.length >= maxChunks) return chunks;
    }
  }

  if (current && chunks.length < maxChunks) {
    chunks.push(current);
  }

  return chunks;
}

/**
 * Runs Groq text generation with automatic model fallback and AI SDK v7 vision file parts.
 */
export async function runGroqText({
  system,
  prompt,
  images = [],
  maxOutputTokens = 2048,
  preferredModels,
}: {
  system?: string;
  prompt: string;
  images?: GroqImageInput[];
  maxOutputTokens?: number;
  preferredModels?: readonly string[];
}): Promise<string> {
  const groq = getGroqClient();
  let lastError: unknown = null;

  // 1. Try vision model first when images are present
  if (images.length > 0) {
    try {
      const contentParts: Array<
        | { type: "text"; text: string }
        | { type: "file"; data: Buffer; mediaType: string }
      > = [
        { type: "text", text: prompt },
        ...images.map((img) => ({
          type: "file" as const,
          data: img.image,
          mediaType: img.mimeType || "image/jpeg",
        })),
      ];

      const { text } = await generateText({
        model: groq(VISION_MODEL),
        system,
        maxOutputTokens,
        messages: [{ role: "user", content: contentParts }],
      });

      if (text && text.trim().length > 0) {
        return text;
      }
    } catch (err) {
      lastError = err;
      console.error(`Groq vision model (${VISION_MODEL}) failed:`, err);
      // If there's no usable text fallback, throw the vision error
      if (prompt.trim().length < 20) {
        throw err;
      }
    }
  }

  // 2. Try text model chain with automatic fallback
  const chain = preferredModels ?? TEXT_MODEL_CHAIN;
  for (const modelId of chain) {
    try {
      const { text } = await generateText({
        model: groq(modelId),
        system,
        prompt,
        maxOutputTokens,
      });

      if (text && text.trim().length > 0) {
        return text;
      }
    } catch (err) {
      lastError = err;
      console.error(`Groq model (${modelId}) failed:`, err);
    }
  }

  throw lastError ?? new Error("All AI models failed to respond.");
}

/**
 * Summarizes short or long contexts safely under Groq's 8,000 TPM per-model cap.
 * Long documents are chunked and extracted across distinct model TPM buckets before synthesis.
 */
export async function summarizeLongContext({
  plainText,
  images = [],
  system,
  buildPrompt,
  maxOutputTokens = 2200,
}: {
  plainText: string;
  images?: GroqImageInput[];
  system: string;
  buildPrompt: (sourceMaterial: string) => string;
  maxOutputTokens?: number;
}): Promise<string> {
  if (plainText.length <= 14000 || images.length > 0) {
    return runGroqText({
      system,
      prompt: buildPrompt(plainText.slice(0, 14000)),
      images,
      maxOutputTokens,
    });
  }

  const chunks = splitIntoChunks(plainText, 11000, 3);
  const extractOrder = [
    ["openai/gpt-oss-20b", "qwen/qwen3.8-27b", "openai/gpt-oss-120b"],
    ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
  ] as const;

  const briefs = await Promise.all(
    chunks.map(async (chunk, idx) => {
      try {
        const extracted = await runGroqText({
          system:
            "Extract dense, accurate key concepts, definitions, formulas, and source labels from this study section as concise bullet points.",
          prompt: `Section ${idx + 1} of ${chunks.length}:\n${chunk}`,
          maxOutputTokens: 900,
          preferredModels: extractOrder[idx % extractOrder.length],
        });
        return `### Section ${idx + 1}\n${extracted}`;
      } catch (err) {
        console.error(`Chunk ${idx + 1} extraction failed:`, err);
        return `### Section ${idx + 1}\n${chunk.slice(0, 3500)}`;
      }
    })
  );

  const combinedBriefs = briefs.join("\n\n").slice(0, 14000);
  return runGroqText({
    system,
    prompt: buildPrompt(combinedBriefs),
    maxOutputTokens,
  });
}

/**
 * Translates Groq / AI SDK errors into clear, actionable HTTP responses.
 */
export function formatAiError(
  error: unknown,
  fallbackMessage: string
): { message: string; status: number } {
  const errObj = error as { statusCode?: number; status?: number; message?: string } | null;
  const rawMessage = errObj?.message || "";
  const lower = rawMessage.toLowerCase();
  const code = errObj?.statusCode || errObj?.status;

  if (lower.includes("groq_api_key is not configured")) {
    return {
      message: "Study assistant service is not configured on the server.",
      status: 500,
    };
  }
  if (code === 401 || lower.includes("invalid api key") || lower.includes("unauthorized")) {
    return {
      message: "Study assistant credentials are invalid. Please contact support or check server settings.",
      status: 401,
    };
  }
  if (code === 429 || lower.includes("rate limit") || lower.includes("too many requests")) {
    return {
      message:
        "Study assistant is temporarily busy. Please wait a few seconds and try again.",
      status: 429,
    };
  }
  if (code === 413 || lower.includes("too large") || lower.includes("context_length")) {
    return {
      message:
        "Your notes or selected files are too large for a single request. Try deselecting some resources.",
      status: 413,
    };
  }

  return { message: fallbackMessage, status: 500 };
}
