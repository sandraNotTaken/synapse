"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCw, Award, Calendar, Flame, AlertCircle, ChevronLeft, ChevronRight, WifiOff, CheckCircle2, XCircle, SkipForward, ShieldCheck, Mic, MicOff } from "lucide-react";
import { logStudySession, updateCardConfidence } from "@/app/dashboard/study/actions";
import { useOffline } from "@/components/providers/offline-provider";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";

interface Card {
  id: string;
  front: string;
  back: string;
  explanation?: string | null;
}

interface FlashcardReviewSessionProps {
  deckTitle: string;
  courseTitle: string;
  courseColor: string;
  cards: Card[];
}

export default function FlashcardReviewSession({
  deckTitle,
  courseTitle,
  courseColor,
  cards,
}: FlashcardReviewSessionProps) {
  const [activeCards, setActiveCards] = useState<Card[]>(cards);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [ratings, setRatings] = useState<Record<string, "again" | "hard" | "good" | "easy" | "skipped">>({});
  const [resultFilter, setResultFilter] = useState<"all" | "right" | "wrong" | "skipped">("all");
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [similarityScore, setSimilarityScore] = useState<number | null>(null);

  const startTimeRef = useRef<number>(Date.now());
  const recognitionRef = useRef<any>(null);
  const { isOffline, queueCardConfidence, queueStudySession } = useOffline();

  const startListening = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof window === "undefined") return;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition is not supported in this browser. Try Google Chrome.");
      return;
    }

    try {
      const rec = new SpeechRecognition();
      recognitionRef.current = rec;
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = "en-US";

      rec.onstart = () => {
        setIsListening(true);
        setTranscript("Listening...");
        setSimilarityScore(null);
      };

      rec.onresult = (event: any) => {
        const resultText = event.results[0][0].transcript;
        setTranscript(resultText);
        calculateSimilarity(resultText, activeCards[currentIndex].back);
      };

      rec.onerror = (event: any) => {
        console.error("Speech recognition error:", event);
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
      };

      rec.start();
    } catch (err) {
      console.error("Speech Recognition init error:", err);
    }
  };

  const stopListening = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (err) {}
    }
    setIsListening(false);
  };

  const calculateSimilarity = (userText: string, correctText: string) => {
    const clean = (str: string) => str.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(" ").filter(Boolean);
    const userWords = clean(userText);
    const correctWords = clean(correctText);

    if (correctWords.length === 0) {
      setSimilarityScore(100);
      return;
    }

    const matches = correctWords.filter((w) => userWords.includes(w));
    const score = Math.round((matches.length / correctWords.length) * 100);
    setSimilarityScore(score);
  };

  useKeyboardShortcuts(
    {
      space: () => {
        if (!sessionCompleted) {
          setIsFlipped((prev) => !prev);
        }
      },
      enter: () => {
        if (!sessionCompleted) {
          setIsFlipped((prev) => !prev);
        }
      },
      "1": () => {
        if (!sessionCompleted && isFlipped) {
          handleRate("again");
        }
      },
      "2": () => {
        if (!sessionCompleted && isFlipped) {
          handleRate("hard");
        }
      },
      "3": () => {
        if (!sessionCompleted && isFlipped) {
          handleRate("good");
        }
      },
      "4": () => {
        if (!sessionCompleted && isFlipped) {
          handleRate("easy");
        }
      },
      arrowleft: () => {
        if (!sessionCompleted) {
          handlePrev();
        }
      },
      arrowright: () => {
        if (!sessionCompleted) {
          if (isFlipped) {
            handleNext();
          } else {
            setIsFlipped(true);
          }
        }
      },
    },
    [sessionCompleted, isFlipped, currentIndex, activeCards]
  );

  if (cards.length === 0) {
    return (
      <div className="w-full max-w-md rounded-2xl border border-border bg-card/50 p-8 text-center backdrop-blur-xl space-y-4">
        <AlertCircle className="mx-auto h-12 w-12 text-muted-foreground" />
        <h3 className="text-xl font-bold text-foreground">No Cards Found</h3>
        <p className="text-sm text-muted-foreground">
          This deck has no cards. Go to a topic workspace to request some flashcards.
        </p>
        <Link
          href="/dashboard/study"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Study Hub
        </Link>
      </div>
    );
  }

  const currentCard = activeCards[currentIndex] ?? activeCards[0];

  const handleRate = async (rating: "again" | "hard" | "good" | "easy" | "skipped") => {
    if (rating !== "skipped") {
      if (isOffline) {
        queueCardConfidence(currentCard.id, rating);
      } else {
        try {
          await updateCardConfidence(currentCard.id, rating);
        } catch (err) {
          console.error("Failed to update confidence:", err);
        }
      }
    }

    setRatings((prev) => ({ ...prev, [currentCard.id]: rating }));
    setIsFlipped(false);
    setTranscript("");
    setSimilarityScore(null);

    // Timeout to let the flip animation finish before loading next card
    setTimeout(async () => {
      if (currentIndex < activeCards.length - 1) {
        setCurrentIndex((prev) => prev + 1);
      } else {
        await completeSession();
      }
    }, 150);
  };

  const completeSession = async () => {
    const elapsedSeconds = Math.round((Date.now() - startTimeRef.current) / 1000);
    if (isOffline) {
      queueStudySession(Math.max(1, elapsedSeconds));
    } else {
      try {
        await logStudySession(Math.max(1, elapsedSeconds));
      } catch (err) {
        console.error("Failed to log study session:", err);
      }
    }
    setResultFilter("all");
    setSessionCompleted(true);
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setIsFlipped(false);
      setTranscript("");
      setSimilarityScore(null);
      setTimeout(() => {
        setCurrentIndex((prev) => prev - 1);
      }, 150);
    }
  };

  const handleNext = async () => {
    // If moving next without rating, count it as skipped (never right or wrong)
    if (!ratings[currentCard.id]) {
      setRatings((prev) => ({ ...prev, [currentCard.id]: "skipped" }));
    }

    if (currentIndex < activeCards.length - 1) {
      setIsFlipped(false);
      setTranscript("");
      setSimilarityScore(null);
      setTimeout(() => {
        setCurrentIndex((prev) => prev + 1);
      }, 150);
    } else {
      await completeSession();
    }
  };

  // Score aggregations (skipped cards are strictly excluded from Right/Wrong & accuracy)
  const rightCount = activeCards.filter(
    (c) => ratings[c.id] === "good" || ratings[c.id] === "easy"
  ).length;

  const failedCount = activeCards.filter(
    (c) => ratings[c.id] === "again" || ratings[c.id] === "hard"
  ).length;

  const skippedCards = activeCards.filter(
    (c) => ratings[c.id] === "skipped" || !ratings[c.id]
  );
  const skippedCount = skippedCards.length;
  const answeredCount = rightCount + failedCount;
  const accuracyPercent =
    answeredCount > 0 ? Math.round((rightCount / answeredCount) * 100) : null;

  const filteredCards = activeCards.filter((card) => {
    const rating = ratings[card.id];
    if (resultFilter === "right") return rating === "good" || rating === "easy";
    if (resultFilter === "wrong") return rating === "again" || rating === "hard";
    if (resultFilter === "skipped") return rating === "skipped" || !rating;
    return true;
  });

  const handleReviewSkipped = () => {
    if (skippedCards.length === 0) return;
    setActiveCards(skippedCards);
    setRatings({});
    setCurrentIndex(0);
    setIsFlipped(false);
    setTranscript("");
    setSimilarityScore(null);
    setResultFilter("all");
    startTimeRef.current = Date.now();
    setSessionCompleted(false);
  };

  return (
    <div className="w-full max-w-lg space-y-6">
      {/* Session progress and back button */}
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard/study"
          className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Hub
        </Link>
        {isOffline && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-500 border border-rose-500/30 animate-pulse">
            <WifiOff className="h-3.5 w-3.5" />
            Offline Mode
          </span>
        )}
      </div>

      {!sessionCompleted ? (
        <>
          {/* Progress bar */}
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-300"
              style={{ width: `${((currentIndex + 1) / activeCards.length) * 100}%` }}
            />
          </div>

          {/* Header Info */}
          <div>
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: courseColor }}
              />
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {courseTitle}
              </span>
            </div>
            <h2 className="mt-1 text-2xl font-bold text-foreground truncate">{deckTitle}</h2>
          </div>

          {/* 3D Flip Card Container */}
          <div
            className="group relative min-h-[440px] w-full cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            style={{ perspective: "1000px" }}
            onClick={() => setIsFlipped(!isFlipped)}
            tabIndex={0}
            role="button"
            aria-label={`Flashcard: ${currentCard.front}. Click or press space to flip and reveal answer.`}
            aria-live="polite"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setIsFlipped(!isFlipped);
              }
            }}
          >
            {/* The actual Card flipping node */}
            <div
              className="relative min-h-[440px] w-full transition-all duration-500 ease-out"
              style={{
                transformStyle: "preserve-3d",
                transform: isFlipped ? "rotateY(180deg)" : "none",
              }}
            >
              {/* CARD FRONT FACE */}
              <div
                className="absolute inset-0 flex flex-col justify-between p-8 sm:p-10 rounded-2xl border border-border bg-card/90 shadow-2xl backdrop-blur-xl"
                style={{
                  backfaceVisibility: "hidden",
                  WebkitBackfaceVisibility: "hidden",
                }}
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-500">
                    Question / Term
                  </span>
                  <span className="rounded-full bg-indigo-500/10 px-3 py-1 text-[11px] font-bold text-indigo-500">
                    Card {currentIndex + 1} of {activeCards.length}
                  </span>
                </div>

                <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-6 w-full">
                  <p className="text-xl sm:text-2xl font-bold leading-relaxed text-foreground max-w-2xl">
                    {currentCard.front}
                  </p>
                  {transcript && (
                    <div className="mt-6 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3.5 text-xs text-indigo-600 dark:text-indigo-400 text-left max-w-xl animate-fade-in w-full">
                      <span className="font-bold block mb-1">Your Voice Answer:</span>
                      "{transcript}"
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 pt-3 border-t border-border/40">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground font-semibold">
                    <RotateCw className="h-3.5 w-3.5 animate-pulse text-indigo-500" />
                    <span>Flip card or press <kbd className="font-mono bg-muted px-1.5 py-0.5 rounded">Space</kbd></span>
                  </div>

                  <button
                    type="button"
                    onClick={isListening ? stopListening : startListening}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      isListening
                        ? "bg-rose-500 text-white animate-pulse"
                        : "bg-indigo-500/10 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20"
                    }`}
                  >
                    {isListening ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        <span>Stop Mic</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        <span>Speech Recall</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* CARD BACK FACE (Rotated 180 degrees initially) */}
              <div
                className="absolute inset-0 flex flex-col justify-between p-8 sm:p-10 rounded-2xl border border-border bg-card/90 shadow-2xl backdrop-blur-xl"
                style={{
                  backfaceVisibility: "hidden",
                  WebkitBackfaceVisibility: "hidden",
                  transform: "rotateY(180deg)",
                }}
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-cyan-500">
                    Answer / Explanation
                  </span>
                  <span className="rounded-full bg-cyan-500/10 px-3 py-1 text-[11px] font-bold text-cyan-500">
                    Card {currentIndex + 1} of {activeCards.length}
                  </span>
                </div>

                <div className="flex-1 flex flex-col items-center justify-center text-center overflow-y-auto no-scrollbar px-4 py-6 w-full">
                  <p className="text-lg sm:text-xl font-medium leading-relaxed text-foreground max-w-2xl">
                    {currentCard.back}
                  </p>
                  
                  {similarityScore !== null && (
                    <div className="mt-4 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3.5 text-xs text-indigo-600 dark:text-indigo-400 text-left max-w-xl w-full">
                      <div className="flex items-center justify-between font-bold">
                        <span>Speech Match Accuracy</span>
                        <span className="text-indigo-500">{similarityScore}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden mt-1.5">
                        <div
                          className={`h-full transition-all duration-300 rounded-full ${
                            similarityScore >= 80 ? "bg-emerald-500" : similarityScore >= 50 ? "bg-indigo-500" : similarityScore >= 20 ? "bg-amber-500" : "bg-rose-500"
                          }`}
                          style={{ width: `${similarityScore}%` }}
                        />
                      </div>
                      <span className="block text-[10px] text-muted-foreground mt-2">
                        Suggested confidence level rating: <strong className="text-foreground">{similarityScore >= 80 ? "Easy" : similarityScore >= 50 ? "Good" : similarityScore >= 20 ? "Hard" : "Again"}</strong>
                      </span>
                    </div>
                  )}

                  {currentCard.explanation && (
                    <div className="mt-4 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3.5 text-xs text-muted-foreground text-left max-w-xl w-full">
                      <span className="font-bold text-indigo-500 block mb-1">Tutor Explanation:</span>
                      {currentCard.explanation}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground font-semibold pt-3 border-t border-border/40">
                  <RotateCw className="h-3.5 w-3.5 text-cyan-500" />
                  <span>Rate your recall below to set next review interval</span>
                </div>
              </div>
            </div>
          </div>

          {/* Manual navigation controls */}
          <div className="flex items-center justify-between gap-4 mt-2 mb-4 bg-muted/35 p-2.5 rounded-2xl border border-border">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentIndex === 0}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:pointer-events-none"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Card {currentIndex + 1} of {activeCards.length}
            </span>
            
            <button
              type="button"
              onClick={handleNext}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <span>{currentIndex === activeCards.length - 1 ? "Finish" : "Next"}</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Rating controls - only active when card is flipped */}
          <div className="space-y-3">
            {isFlipped ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => handleRate("again")}
                    className="flex flex-col items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-500/5 py-3 cursor-pointer transition hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 dark:hover:text-white"
                  >
                    <span className="text-sm font-bold">Again</span>
                    <span className="text-[9px] mt-0.5 opacity-70">&lt;1m</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRate("hard")}
                    className="flex flex-col items-center justify-center rounded-2xl border border-orange-500/20 bg-orange-500/5 py-3 cursor-pointer transition hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 dark:hover:text-white"
                  >
                    <span className="text-sm font-bold">Hard</span>
                    <span className="text-[9px] mt-0.5 opacity-70">10m</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRate("good")}
                    className="flex flex-col items-center justify-center rounded-2xl border border-indigo-500/20 bg-indigo-500/5 py-3 cursor-pointer transition hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 dark:hover:text-white"
                  >
                    <span className="text-sm font-bold">Good</span>
                    <span className="text-[9px] mt-0.5 opacity-70">1d</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRate("easy")}
                    className="flex flex-col items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/5 py-3 cursor-pointer transition hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 dark:hover:text-white"
                  >
                    <span className="text-sm font-bold">Easy</span>
                    <span className="text-[9px] mt-0.5 opacity-70">3d</span>
                  </button>
                </div>
                
                <button
                  type="button"
                  onClick={() => handleRate("skipped")}
                  className="w-full rounded-2xl border border-border bg-card py-3 text-xs font-bold text-muted-foreground transition hover:bg-muted"
                >
                  Skip / Leave Unanswered
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsFlipped(true)}
                  className="flex-1 rounded-2xl bg-indigo-600 py-4 text-sm font-bold text-white cursor-pointer transition hover:bg-indigo-500 active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  <RotateCw className="h-4 w-4" />
                  Flip to Reveal Answer
                </button>
                <button
                  type="button"
                  onClick={() => handleRate("skipped")}
                  className="rounded-2xl border border-border bg-card px-5 py-4 text-sm font-bold text-muted-foreground transition hover:bg-muted"
                >
                  Skip
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Completion Panel with skips included */
        <div className="rounded-2xl border border-border bg-card/60 p-6 text-center backdrop-blur-xl space-y-6 shadow-xl max-h-[85vh] overflow-y-auto no-scrollbar">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 shadow-lg text-white">
            <Award className="h-7 w-7" />
          </div>

          <div className="space-y-1">
            <h2 className="text-2xl font-black text-foreground">Session Completed!</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Review completed for <strong>{deckTitle}</strong>. Here is your scorecard.
            </p>
          </div>

          {/* Right / Wrong / Skipped Scorecard */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-center">
              <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block">Right</span>
              <h4 className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{rightCount}</h4>
            </div>
            <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-center">
              <span className="text-[9px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider block">Wrong</span>
              <h4 className="text-lg font-black text-rose-600 dark:text-rose-400 mt-0.5">{failedCount}</h4>
            </div>
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-center">
              <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider block">Skipped</span>
              <h4 className="text-lg font-black text-amber-600 dark:text-amber-400 mt-0.5">{skippedCount}</h4>
            </div>
          </div>

          {accuracyPercent !== null && (
            <p className="text-[11px] font-semibold text-muted-foreground">
              Accuracy: <strong className="text-foreground">{accuracyPercent}%</strong>{" "}
              ({rightCount} of {answeredCount} answered &middot; excludes {skippedCount} skipped)
            </p>
          )}

          {/* Card-by-Card Detailed Result breakdown with filter tabs */}
          <div className="space-y-3 text-left">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Review Breakdown
              </h3>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "all", label: `All (${activeCards.length})` },
                    { id: "right", label: `Right (${rightCount})` },
                    { id: "wrong", label: `Wrong (${failedCount})` },
                    { id: "skipped", label: `Skipped (${skippedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setResultFilter(tab.id)}
                    className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                      resultFilter === tab.id
                        ? "bg-indigo-600 text-white"
                        : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {filteredCards.map((card, idx) => {
                const rating = ratings[card.id];
                const isRight = rating === "good" || rating === "easy";
                const isFail = rating === "again" || rating === "hard";
                const isSkipped = rating === "skipped" || !rating;
                const cardNumber = activeCards.findIndex((c) => c.id === card.id) + 1 || idx + 1;

                return (
                  <div
                    key={card.id || idx}
                    className={`rounded-xl border p-4 space-y-2.5 text-xs transition duration-200 ${
                      isRight
                        ? "border-emerald-500/20 bg-emerald-500/[0.02]"
                        : isFail
                        ? "border-rose-500/20 bg-rose-500/[0.02]"
                        : "border-amber-500/25 bg-amber-500/[0.03]"
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-border/40 pb-2">
                      <span className="font-bold text-foreground">Card #{cardNumber}</span>
                      
                      {isRight && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Right</span>
                        </span>
                      )}
                      
                      {isFail && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-rose-500/10 text-rose-500 border border-rose-500/20">
                          <XCircle className="h-3 w-3" />
                          <span>Wrong</span>
                        </span>
                      )}
                      
                      {isSkipped && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                          <SkipForward className="h-3 w-3" />
                          <span>Skipped &mdash; Not Graded</span>
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      <p className="font-bold text-foreground">Question:</p>
                      <p className="text-muted-foreground bg-muted/20 p-2.5 rounded-lg border border-border/40 leading-relaxed font-medium">
                        {card.front}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <p className="font-bold text-indigo-500">Answer:</p>
                      <p className="text-muted-foreground bg-muted/20 p-2.5 rounded-lg border border-border/40 leading-relaxed font-medium">
                        {card.back}
                      </p>
                    </div>

                    {/* Explanation display for all cards */}
                    <div className="space-y-1">
                      <p className="font-bold text-cyan-600 dark:text-cyan-400">Explanation & Rationale:</p>
                      <p className="text-muted-foreground bg-indigo-500/[0.03] p-2.5 rounded-lg border border-indigo-500/10 leading-relaxed font-medium italic">
                        {card.explanation || card.back || "Concept reviewed during study session."}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-border/60">
            {skippedCount > 0 && (
              <button
                type="button"
                onClick={handleReviewSkipped}
                className="flex-1 min-w-[140px] cursor-pointer rounded-xl border border-amber-500/30 bg-amber-500/10 py-3 px-3 text-xs font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition inline-flex items-center justify-center gap-1.5"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Review Skipped ({skippedCount})
              </button>
            )}
            <button
              onClick={() => {
                setActiveCards(cards);
                setCurrentIndex(0);
                setIsFlipped(false);
                setRatings({});
                setResultFilter("all");
                setTranscript("");
                setSimilarityScore(null);
                startTimeRef.current = Date.now();
                setSessionCompleted(false);
              }}
              className="flex-1 min-w-[120px] cursor-pointer rounded-xl border border-border bg-card py-3 px-3 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground transition"
            >
              Restart Deck
            </button>
            <Link
              href="/dashboard/study"
              className="flex-1 min-w-[100px] cursor-pointer rounded-xl bg-indigo-600 py-3 px-3 text-xs font-bold text-white hover:bg-indigo-500 transition text-center"
            >
              Finish
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
