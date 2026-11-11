import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import FlashcardReviewSession from "../[deckId]/flashcard-review-session";

export default async function WeakSpotsDrillPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string }>;
}) {
  const session = await auth();

  if (!session?.user?.email) {
    redirect("/login");
  }

  const { courseId } = await searchParams;

  // Build filter query for weak cards
  const now = new Date();
  const whereClause: any = {
    deck: {
      topic: {
        course: {
          user: {
            email: session.user.email,
          },
          ...(courseId ? { id: courseId } : {}),
        },
      },
    },
    OR: [
      { confidence: { lte: 2 } },
      { repetitions: 0 },
      { easeFactor: { lt: 2.2 } },
      { dueDate: { lt: now } },
    ],
  };

  const weakCards = await prisma.card.findMany({
    where: whereClause,
    include: {
      deck: {
        include: {
          topic: {
            include: {
              course: true,
            },
          },
        },
      },
    },
    orderBy: [
      { confidence: "asc" }, // Most failed first
      { dueDate: "asc" },     // Most overdue first
    ],
    take: 30, // Focus on top 30 most critical cards
  });

  // If there are no weak spots, show clean completion state
  if (weakCards.length === 0) {
    return (
      <main className="min-h-[80vh] flex flex-col items-center justify-center px-4 py-12 text-center">
        <div className="max-w-md w-full rounded-3xl border border-emerald-500/20 bg-card/60 p-8 backdrop-blur-xl shadow-2xl space-y-5">
          <div className="mx-auto rounded-2xl bg-emerald-500/10 p-4 text-emerald-500 w-fit">
            <ShieldCheck className="h-10 w-10" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-foreground">Zero Weak Spots!</h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Incredible work! All of your flashcards currently have high retention and healthy spaced repetition intervals.
            </p>
          </div>
          <Link
            href="/dashboard/study"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-xs font-bold text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-600/20"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Return to Study Hub</span>
          </Link>
        </div>
      </main>
    );
  }

  const courseTitle = courseId && weakCards[0] ? weakCards[0].deck.topic.course.title : "All Courses";
  const courseColor = courseId && weakCards[0] ? weakCards[0].deck.topic.course.color : "#F43F5E";

  return (
    <main className="min-h-[85vh] flex flex-col items-center justify-center px-4 py-8">
      {/* Top Banner indicating Emergency Drill Mode */}
      <div className="mb-4 flex items-center justify-between w-full max-w-2xl px-2">
        <Link
          href="/dashboard/study"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Study Hub</span>
        </Link>
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-500">
          <Zap className="h-3 w-3 fill-rose-500" />
          Emergency Drill &middot; {weakCards.length} Vulnerable Cards
        </span>
      </div>

      <FlashcardReviewSession
        deckTitle="Targeted Weak-Spot Drill"
        courseTitle={courseTitle}
        courseColor={courseColor}
        cards={weakCards.map((c) => ({
          id: c.id,
          front: c.front,
          back: c.back,
          explanation: c.explanation,
        }))}
      />
    </main>
  );
}
