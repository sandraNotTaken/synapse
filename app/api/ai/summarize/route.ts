import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { resolveAiContext } from "@/lib/ai-attachments";
import { formatAiError, summarizeLongContext } from "@/lib/groq-runner";

export const maxDuration = 60;

export interface StudyGuidePayload {
  title: string;
  executiveOverview: string;
  keyTakeaways: Array<{
    heading: string;
    points: string[];
    source?: string;
  }>;
  glossary: Array<{
    term: string;
    definition: string;
  }>;
  examQuestions: Array<{
    question: string;
    answer: string;
  }>;
  audioScript: string;
}

function buildMarkdownFromGuide(guide: StudyGuidePayload): string {
  const parts: string[] = [];
  parts.push(`# ${guide.title}`);
  parts.push(`## Executive Overview\n${guide.executiveOverview}`);

  if (guide.keyTakeaways.length > 0) {
    parts.push("## Key Takeaways");
    for (const section of guide.keyTakeaways) {
      const srcSuffix = section.source ? ` (${section.source})` : "";
      parts.push(`### ${section.heading}${srcSuffix}`);
      for (const pt of section.points) {
        parts.push(`- ${pt}`);
      }
    }
  }

  if (guide.glossary.length > 0) {
    parts.push("## Key Terms & Glossary");
    for (const g of guide.glossary) {
      parts.push(`- **${g.term}**: ${g.definition}`);
    }
  }

  if (guide.examQuestions.length > 0) {
    parts.push("## Self-Check Questions");
    guide.examQuestions.forEach((qa, i) => {
      parts.push(`${i + 1}. **${qa.question}** — ${qa.answer}`);
    });
  }

  return parts.join("\n\n");
}

function parseStudyGuide(raw: string): StudyGuidePayload | null {
  try {
    const fenced = raw.replace(/```json\s*/gi, "").replace(/```\s*/g, "");
    const match = fenced.match(/\{[\s\S]*\}/);
    if (!match) return null;

    const parsed = JSON.parse(match[0]);
    if (
      !parsed ||
      typeof parsed.executiveOverview !== "string" ||
      !Array.isArray(parsed.keyTakeaways)
    ) {
      return null;
    }

    return {
      title:
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim()
          : "Study Guide",
      executiveOverview: parsed.executiveOverview.trim(),
      keyTakeaways: parsed.keyTakeaways
        .filter(
          (s: any) => s && typeof s.heading === "string" && Array.isArray(s.points)
        )
        .map((s: any) => ({
          heading: s.heading.trim(),
          points: s.points
            .filter((p: unknown): p is string => typeof p === "string")
            .map((p: string) => p.trim())
            .filter(Boolean),
          source: typeof s.source === "string" ? s.source.trim() : undefined,
        })),
      glossary: Array.isArray(parsed.glossary)
        ? parsed.glossary
            .filter(
              (g: any) =>
                g && typeof g.term === "string" && typeof g.definition === "string"
            )
            .map((g: any) => ({
              term: g.term.trim(),
              definition: g.definition.trim(),
            }))
        : [],
      examQuestions: Array.isArray(parsed.examQuestions)
        ? parsed.examQuestions
            .filter(
              (q: any) =>
                q && typeof q.question === "string" && typeof q.answer === "string"
            )
            .map((q: any) => ({
              question: q.question.trim(),
              answer: q.answer.trim(),
            }))
        : [],
      audioScript:
        typeof parsed.audioScript === "string" ? parsed.audioScript.trim() : "",
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { content, attachmentIds } = await req.json();

    const { plainText, images, sources, hasContent } = await resolveAiContext({
      content,
      attachmentIds,
      userEmail: session.user.email,
    });

    if (!hasContent) {
      return NextResponse.json(
        { error: "Add some notes or select a saved resource to summarize." },
        { status: 400 }
      );
    }

    const sourceList = sources.length > 0 ? sources.join(", ") : "Your Notes";

    const systemPrompt = `You are Synapse Study Guide Generator, built for active exam mastery.
Analyze ONLY the provided study sources (${sourceList}) and any attached images.
Return strictly a single raw JSON object (no markdown fences, no commentary outside JSON) with this exact schema:
{
  "title": "Short descriptive title",
  "executiveOverview": "2-4 clear sentences capturing the big picture without raw markdown symbols",
  "keyTakeaways": [
    {
      "heading": "Theme or Concept Name",
      "points": ["Clear, concise bullet point", "Another key insight"],
      "source": "Exact source name from the list"
    }
  ],
  "glossary": [
    { "term": "Key Term", "definition": "Crisp student-friendly definition" }
  ],
  "examQuestions": [
    { "question": "Likely exam question?", "answer": "Direct accurate answer grounded in the sources" }
  ],
  "audioScript": "A friendly, natural 4-6 sentence spoken briefing explaining the topic as if narrating an Audio Overview podcast for a student."
}
Rules:
- Do NOT put markdown asterisks, hashes, or backticks inside JSON strings.
- Never output raw HTML tags such as <br>, <p>, or <b> inside JSON strings.
- Produce 3-5 keyTakeaways sections, 4-6 glossary terms, and 4-5 examQuestions when the source material supports it.`;

    const rawText = await summarizeLongContext({
      plainText,
      images,
      system: systemPrompt,
      buildPrompt: (sourceMaterial) =>
        `Sources (${sourceList}):\n${sourceMaterial || "(Analyze the attached images.)"}`,
      maxOutputTokens: 2400,
    });

    const studyGuide = parseStudyGuide(rawText);
    const summary = studyGuide ? buildMarkdownFromGuide(studyGuide) : rawText;

    return NextResponse.json({ summary, studyGuide, sources });
  } catch (error) {
    console.error("AI Summarize error:", error);
    const { message, status } = formatAiError(
      error,
      "Failed to generate study guide. Please try again."
    );
    return NextResponse.json({ error: message }, { status });
  }
}
