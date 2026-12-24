import { promises as fs } from "fs";
import { join } from "path";
import { prisma } from "@/lib/prisma";
import { stripHtmlToPlainText } from "@/lib/groq-runner";

export interface ResolvedImagePart {
  type: "image";
  image: Buffer;
  mimeType: string;
}

export interface ResolvedAiContext {
  combinedText: string;
  plainText: string;
  sources: string[];
  images: ResolvedImagePart[];
  hasContent: boolean;
}

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Resolves note HTML content, inline uploaded images, and saved TopicAttachment references
 * into combined text + vision image parts for AI endpoints.
 */
export async function resolveAiContext({
  content = "",
  attachmentIds = [],
  userEmail,
}: {
  content?: string;
  attachmentIds?: string[];
  userEmail: string;
}): Promise<ResolvedAiContext> {
  const images: ResolvedImagePart[] = [];
  const seenAttachmentIds = new Set<string>();
  const docSections: string[] = [];
  const sources: string[] = [];

  // 1. Resolve inline <img src="..."> tags embedded inside note HTML
  const imgRegex = /<img[^>]+src=["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = imgRegex.exec(content)) !== null) {
    const url = match[1];
    try {
      if (url.startsWith("/api/uploads/")) {
        const id = url.replace("/api/uploads/", "").split(/[?#]/)[0];
        if (!id || seenAttachmentIds.has(id)) continue;
        seenAttachmentIds.add(id);

        const att = await prisma.topicAttachment.findFirst({
          where: { id, user: { email: userEmail } },
          select: { fileName: true, data: true, mimeType: true },
        });
        if (att && att.mimeType.startsWith("image/")) {
          images.push({
            type: "image",
            image: Buffer.from(att.data),
            mimeType: att.mimeType,
          });
          if (!sources.includes(att.fileName)) sources.push(att.fileName);
        }
      } else if (url.startsWith("/uploads/")) {
        const filePath = join(process.cwd(), "public", url);
        const buffer = await fs.readFile(filePath);
        const ext = url.split(".").pop()?.toLowerCase();
        const mimeType =
          ext === "png"
            ? "image/png"
            : ext === "gif"
            ? "image/gif"
            : ext === "webp"
            ? "image/webp"
            : "image/jpeg";
        images.push({ type: "image", image: buffer, mimeType });
      }
    } catch (err) {
      console.error("Failed to read inline image for AI:", url, err);
    }
  }

  // 2. Resolve explicitly selected Saved Resources (attachmentIds)
  const uniqueIds = Array.from(
    new Set(
      (Array.isArray(attachmentIds) ? attachmentIds : []).filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0
      )
    )
  );

  for (const id of uniqueIds) {
    if (seenAttachmentIds.has(id)) continue;
    seenAttachmentIds.add(id);

    try {
      const att = await prisma.topicAttachment.findFirst({
        where: { id, user: { email: userEmail } },
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          data: true,
          extractedText: true,
        },
      });
      if (!att) continue;

      if (att.mimeType.startsWith("image/")) {
        images.push({
          type: "image",
          image: Buffer.from(att.data),
          mimeType: att.mimeType,
        });
        if (!sources.includes(att.fileName)) sources.push(att.fileName);
        continue;
      }

      let docText = att.extractedText?.trim() || "";
      const lowerName = att.fileName.toLowerCase();

      if (!docText && (lowerName.endsWith(".docx") || att.mimeType === DOCX_MIME)) {
        const mammoth = await import("mammoth");
        const result = await mammoth.extractRawText({
          buffer: Buffer.from(att.data),
        });
        docText = result.value.trim();
        if (docText) {
          await prisma.topicAttachment.update({
            where: { id: att.id },
            data: { extractedText: docText },
          });
        }
      } else if (!docText && (lowerName.endsWith(".txt") || lowerName.endsWith(".md"))) {
        docText = Buffer.from(att.data).toString("utf-8").trim();
        if (docText) {
          await prisma.topicAttachment.update({
            where: { id: att.id },
            data: { extractedText: docText },
          });
        }
      }

      if (docText) {
        docSections.push(
          `\n\n--- Referenced Resource: ${att.fileName} ---\n${docText}`
        );
        if (!sources.includes(att.fileName)) sources.push(att.fileName);
      }
    } catch (err) {
      console.error("Failed to resolve saved resource for AI:", id, err);
    }
  }

  const notesWithoutImages = content.replace(/<img[^>]+>/g, "");
  const plainNotes = stripHtmlToPlainText(notesWithoutImages);
  if (plainNotes.length > 0) {
    sources.unshift("Your Notes");
  }
  const combinedText = `${notesWithoutImages}${docSections.join("")}`.trim();
  const plainText = [
    plainNotes ? `--- Source: Your Notes ---\n${plainNotes}` : "",
    ...docSections.map((s) => s.trim()),
  ]
    .filter(Boolean)
    .join("\n\n");
  const hasContent =
    plainNotes.length > 0 || docSections.length > 0 || images.length > 0;

  return { combinedText, plainText, sources, images, hasContent };
}
