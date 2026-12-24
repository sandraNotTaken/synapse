import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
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

    const { content, topicId, count, difficulty, attachmentIds } =
      await req.json();

    if (!topicId) {
      return NextResponse.json(
        { error: "Topic ID is required" },
        { status: 400 }
      );
    }

    const cardCount = typeof count === "number" ? count : 10;
    const diffLevel = typeof difficulty === "string" ? difficulty : "intermediate";

    // Verify ownership of the topic
    const topic = await prisma.topic.findFirst({
      where: {
        id: topicId,
        course: {
          user: {
            email: session.user.email,
          },
        },
      },
    });

    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const { plainText, images, hasContent } = await resolveAiContext({
      content,
      attachmentIds,
      userEmail: session.user.email,
    });

    if (!hasContent) {
      return NextResponse.json(
        { error: "Notes content is too empty to generate flashcards." },
        { status: 400 }
      );
    }

    const systemPrompt = `You are an expert study aid generator. Extract the key terms, definitions, formulas, and concepts from the user's study notes and convert them into exactly ${cardCount} high-quality flashcards (Question/Front and Answer/Back pairs). Ensure questions are clear and answers are concise. Target the question difficulty at a ${diffLevel} level. Your response must be a single raw JSON object matching the requested schema, with no markdown code blocks, preambles, or formatting.`;

    const promptText = `Extract exactly ${cardCount} flashcards of ${diffLevel} difficulty from these study notes and any attached images or referenced resources.
Output schema:
{
  "cards": [
    {
      "front": "The question or term",
      "back": "The answer or definition"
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

    let object: { cards?: Array<{ front: string; back: string }> } = {};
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

    if (!object.cards || object.cards.length === 0) {
      return NextResponse.json(
        { error: "No flashcards could be generated from the content." },
        { status: 422 }
      );
    }

    // Save cards to a new deck
    const deck = await prisma.deck.create({
      data: {
        title: `Generated Deck - ${new Date().toLocaleDateString()}`,
        topicId: topicId,
        cards: {
          create: object.cards.map((card) => ({
            front: card.front,
            back: card.back,
          })),
        },
      },
      include: {
        cards: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Successfully generated ${deck.cards.length} flashcards!`,
      deckId: deck.id,
      cardCount: deck.cards.length,
    });
  } catch (error) {
    console.error("AI Flashcards error:", error);
    const { message, status } = formatAiError(
      error,
      "Failed to generate flashcards. Please try again."
    );
    return NextResponse.json({ error: message }, { status });
  }
}
