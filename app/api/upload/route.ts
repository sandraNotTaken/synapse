import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const ALLOWED_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "pdf",
  "txt",
  "md",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
];
const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4MB limit (safe for serverless request bodies & Postgres bytea)

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { id: true },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const topicIdRaw = formData.get("topicId");
    const topicId =
      typeof topicIdRaw === "string" && topicIdRaw.trim().length > 0
        ? topicIdRaw.trim()
        : null;
    const inLibrary = formData.get("inLibrary") !== "false";

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File size exceeds 4MB limit" },
        { status: 400 }
      );
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return NextResponse.json(
        {
          error:
            "Invalid file type. Allowed formats: PNG, JPG, GIF, WebP, PDF, TXT, MD, DOC, DOCX, XLS, XLSX, PPT, PPTX",
        },
        { status: 400 }
      );
    }

    if (topicId) {
      const topic = await prisma.topic.findFirst({
        where: {
          id: topicId,
          course: {
            userId: user.id,
          },
        },
        select: { id: true },
      });
      if (!topic) {
        return NextResponse.json({ error: "Topic not found" }, { status: 404 });
      }
    }

    const bytes = await file.arrayBuffer();
    const mimeType =
      file.type && file.type !== "application/octet-stream"
        ? file.type
        : MIME_BY_EXTENSION[ext] || "application/octet-stream";

    const attachment = await prisma.topicAttachment.create({
      data: {
        fileName: file.name,
        mimeType,
        size: file.size,
        data: new Uint8Array(bytes),
        inLibrary,
        topicId,
        userId: user.id,
      },
      select: {
        id: true,
        fileName: true,
        mimeType: true,
        size: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      id: attachment.id,
      url: `/api/uploads/${attachment.id}`,
      filename: attachment.fileName,
      mimeType: attachment.mimeType,
      size: attachment.size,
      hasExtractedText: false,
      createdAt: attachment.createdAt.toISOString(),
    });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
