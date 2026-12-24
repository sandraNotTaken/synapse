import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { resolveAiContext } from "@/lib/ai-attachments";
import { formatAiError, runGroqText } from "@/lib/groq-runner";

export const maxDuration = 60;

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { question, history = [], content, attachmentIds } = await req.json();
    const cleanQuestion = typeof question === "string" ? question.trim() : "";

    if (!cleanQuestion) {
      return NextResponse.json(
        { error: "Please enter a question." },
        { status: 400 }
      );
    }

    const { plainText, images, sources, hasContent } = await resolveAiContext({
      content,
      attachmentIds,
      userEmail: session.user.email,
    });

    if (!hasContent) {
      return NextResponse.json(
        {
          error:
            "Add some notes or select a saved resource first so I can answer from your sources.",
        },
        { status: 400 }
      );
    }

    const recentHistory = (Array.isArray(history) ? history : [])
      .filter(
        (m): m is ChatMessage =>
          m &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string"
      )
      .slice(-6)
      .map(
        (m) =>
          `${m.role === "user" ? "Student" : "Tutor"}: ${m.content.slice(0, 600)}`
      )
      .join("\n");

    const sourceListText =
      sources.length > 0 ? sources.join(", ") : "Your Notes";

    const systemPrompt = `You are Synapse Notebook Tutor — a grounded study assistant inspired by NotebookLM.
Rules:
1. Answer strictly using the provided study sources (${sourceListText}) and any attached images.
2. Cite the source inline in brackets whenever referencing a point, e.g., [Your Notes] or [lecture.pdf].
3. If the student asks something not covered in the sources, state that clearly instead of guessing.
4. Keep formatting clean and scannable with short headings and bullet points. Do NOT output tables or dense walls of text.`;

    const prompt = [
      `Available Sources:\n${plainText.slice(0, 12000) || "(See attached images.)"}`,
      recentHistory ? `\nRecent Conversation:\n${recentHistory}` : "",
      `\nStudent Question:\n${cleanQuestion}`,
    ]
      .filter(Boolean)
      .join("\n");

    const answer = await runGroqText({
      system: systemPrompt,
      prompt,
      images,
      maxOutputTokens: 1200,
    });

    return NextResponse.json({ answer, sources });
  } catch (error) {
    console.error("AI Notebook Chat error:", error);
    const { message, status } = formatAiError(
      error,
      "Failed to answer your question. Please try again."
    );
    return NextResponse.json({ error: message }, { status });
  }
}
