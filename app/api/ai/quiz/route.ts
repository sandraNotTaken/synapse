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

    const { content, count, difficulty, attachmentIds } = await req.json();

    const { plainText, images, hasContent } = await resolveAiContext({
      content,
      attachmentIds,
      userEmail: session.user.email,
    });

    if (!hasContent) {
      return NextResponse.json(
        { error: "Notes content is too empty to generate a quiz." },
        { status: 400 }
      );
    }

    const quizCount = typeof count === "number" ? count : 5;
    const diffLevel = typeof difficulty === "string" ? difficulty : "intermediate";

    const systemPrompt = `You are an expert exam designer. Generate exactly ${quizCount} multiple-choice questions (MCQs) of ${diffLevel} difficulty based on the user's study notes and any attached images or referenced resources. Ensure questions are challenging, clear, and test actual understanding at a ${diffLevel} level. Include exactly 4 options per question, index the correct answer (0-3), and write a clear explanatory rationale. Your response must be a single raw JSON object matching the requested schema, with no markdown code blocks, preambles, or formatting.`;

    const promptText = `Generate a quiz of exactly ${quizCount} questions with a ${diffLevel} difficulty level from these study notes and any attached images or referenced resources.
Output schema:
{
  "questions": [
    {
      "question": "The quiz question text",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Why Option A is correct"
    }
  ]
}

Study Notes:
${plainText.slice(0, 14000)}`;

    const textResult = await runGroqText({
      system: systemPrompt,
      prompt: promptText,
      images,
      maxOutputTokens: 2400,
    });

    let object: {
      questions?: Array<{
        question: string;
        options: string[];
        correctIndex: number;
        explanation: string;
      }>;
    } = {};

    try {
      const match = textResult.match(/\{[\s\S]*\}/);
      const jsonString = match ? match[0] : textResult;
      object = JSON.parse(jsonString);
    } catch {
      console.error("Failed to parse JSON response:", textResult);
      return NextResponse.json(
        { error: "Generated an invalid response format. Please try again." },
        { status: 500 }
      );
    }

    if (!object.questions || object.questions.length === 0) {
      return NextResponse.json(
        { error: "No quiz questions could be generated." },
        { status: 422 }
      );
    }

    return NextResponse.json({ questions: object.questions });
  } catch (error) {
    console.error("AI Quiz error:", error);
    const { message, status } = formatAiError(
      error,
      "Failed to generate quiz. Please try again."
    );
    return NextResponse.json({ error: message }, { status });
  }
}
