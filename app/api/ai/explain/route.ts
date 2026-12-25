import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { resolveAiContext } from "@/lib/ai-attachments";
import { formatAiError, runGroqText } from "@/lib/groq-runner";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { content, attachmentIds } = await req.json();

    const { plainText, images, hasContent } = await resolveAiContext({
      content,
      attachmentIds,
      userEmail: session.user.email,
    });

    if (!hasContent) {
      return NextResponse.json(
        { error: "Notes content is too empty to explain." },
        { status: 400 }
      );
    }

    const systemPrompt =
      "You are an elite academic tutor. Break down and explain the key technical concepts in the user's study notes and any referenced resources. Elaborate on complex terms, provide clear analogies, and list common pitfalls or questions students encounter. Format the output in clean, easy-to-read Markdown with headings and short bullet points. Never output raw HTML tags like <br> or <b>.";

    const prompt =
      images.length > 0
        ? `Explain these study notes in detail. Read, transcribe, and break down any text, key diagrams, formulas, or graphs contained in the attached images as well.\n\nStudy Notes:\n${plainText.slice(0, 12000)}`
        : `Study Notes:\n${plainText.slice(0, 14000)}`;

    const textResult = await runGroqText({
      system: systemPrompt,
      prompt,
      images,
      maxOutputTokens: 2048,
    });

    return NextResponse.json({ explanation: textResult });
  } catch (error) {
    console.error("AI Explain error:", error);
    const { message, status } = formatAiError(
      error,
      "Failed to generate explanation. Please try again."
    );
    return NextResponse.json({ error: message }, { status });
  }
}
