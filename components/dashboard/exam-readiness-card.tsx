"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  ShieldAlert,
  ShieldCheck,
  Zap,
  Target,
  Brain,
  AlertTriangle,
  Flame,
  CheckCircle2,
  Clock,
  Sparkles,
  Info,
  ChevronRight,
  Filter,
} from "lucide-react";
import { CardData, ExamData, calculateReadiness } from "@/lib/readiness";

interface CourseOption {
  id: string;
  title: string;
  color: string;
}

interface ExamReadinessCardProps {
  cards: CardData[];
  exams?: ExamData[];
  courses?: CourseOption[];
}

export default function ExamReadinessCard({
  cards,
  exams = [],
  courses = [],
}: ExamReadinessCardProps) {
  const [selectedCourseId, setSelectedCourseId] = useState<string>("all");
  const [showInfo, setShowInfo] = useState(false);

  // Filter cards and exams by selected course
  const filteredCards = useMemo(() => {
    if (selectedCourseId === "all") return cards;
    return cards.filter((c) => {
      // Find course matching selected ID
      const course = courses.find((crs) => crs.id === selectedCourseId);
      return course ? c.courseTitle === course.title : true;
    });
  }, [cards, selectedCourseId, courses]);

  // Compute readiness offline in real-time
  const readiness = useMemo(() => {
    return calculateReadiness(filteredCards, exams);
  }, [filteredCards, exams]);

  const score = readiness.score;
  const strokeDashoffset = 283 - (283 * score) / 100;

  // Grade badge styling
  const gradeColor =
    score >= 85
      ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/10"
      : score >= 75
      ? "text-blue-500 border-blue-500/30 bg-blue-500/10"
      : score >= 60
      ? "text-amber-500 border-amber-500/30 bg-amber-500/10"
      : "text-rose-500 border-rose-500/30 bg-rose-500/10";

  const ringColor =
    score >= 85
      ? "stroke-emerald-500"
      : score >= 75
      ? "stroke-blue-500"
      : score >= 60
      ? "stroke-amber-500"
      : "stroke-rose-500";

  return (
    <div className="rounded-3xl border border-border bg-card/60 p-5 sm:p-7 backdrop-blur-xl shadow-xl transition-all duration-300">
      {/* Header with Title, Offline Badge & Course Filter */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border/40 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-indigo-500/10 p-2 text-indigo-500 dark:text-indigo-400">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-foreground">
                  Exam Readiness & Diagnostic Engine
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  100% Offline
                </span>
                <button
                  type="button"
                  onClick={() => setShowInfo(!showInfo)}
                  className="text-muted-foreground hover:text-foreground transition p-0.5"
                  title="How is this calculated?"
                >
                  <Info className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Calculates memory retention & predicts exam grade using local SuperMemo-2 decay algorithms.
              </p>
            </div>
          </div>
        </div>

        {/* Filter Dropdown */}
        {courses.length > 0 && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="rounded-xl border border-border bg-card/90 px-3 py-1.5 text-xs font-semibold text-foreground outline-none cursor-pointer hover:border-indigo-500/40 transition"
            >
              <option value="all">All Courses ({cards.length} cards)</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Explanatory Info Banner */}
      {showInfo && (
        <div className="mt-4 rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-4 text-xs text-muted-foreground leading-relaxed animate-fade-in space-y-1.5">
          <p className="font-semibold text-indigo-600 dark:text-indigo-400">
            How your Exam Readiness is calculated:
          </p>
          <p>
            • <strong>Spaced Repetition Decay ($R = e^{'{-\\Delta t/S}'}$)</strong>: Cards decay in retention as days pass after their due date.
          </p>
          <p>
            • <strong>Confidence & Ease</strong>: Cards marked &quot;Hard&quot; or &quot;Again&quot; lower your readiness, while cards with high ease factors and consecutive recall boost your score.
          </p>
          <p>
            • <strong>Zero Internet</strong>: This diagnostic runs entirely on your device without sending any data to cloud servers.
          </p>
        </div>
      )}

      {/* Main Readiness Gauge & Metrics Grid */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12 items-center">
        {/* Left: Animated Readiness Circular Gauge */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 rounded-2xl border border-border/50 bg-card/40">
          <div className="relative flex items-center justify-center">
            <svg className="h-36 w-36 transform -rotate-90">
              <circle
                cx="72"
                cy="72"
                r="45"
                stroke="currentColor"
                strokeWidth="10"
                className="text-muted/30"
                fill="transparent"
              />
              <circle
                cx="72"
                cy="72"
                r="45"
                stroke="currentColor"
                strokeWidth="10"
                strokeDasharray="283"
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                className={`${ringColor} transition-all duration-1000 ease-out`}
                fill="transparent"
              />
            </svg>

            {/* Center Readiness Score & Grade */}
            <div className="absolute flex flex-col items-center text-center">
              <span className="text-3xl font-black text-foreground tracking-tight">
                {score}%
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full border mt-0.5 ${gradeColor}`}
              >
                Grade: {readiness.letterGrade}
              </span>
            </div>
          </div>

          <div className="mt-3 text-center">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${readiness.badgeColor}`}
            >
              {score >= 75 ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              <span>{readiness.title}</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground max-w-xs leading-relaxed">
              {readiness.description}
            </p>
          </div>
        </div>

        {/* Right: Key Breakdown Metrics & Action */}
        <div className="lg:col-span-8 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-border/60 bg-card/50 p-3.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Retention Rate
              </p>
              <p className="text-lg font-extrabold text-foreground mt-1">
                {readiness.retentionRate}%
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Average recall</p>
            </div>

            <div className="rounded-2xl border border-border/60 bg-card/50 p-3.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Mastered
              </p>
              <p className="text-lg font-extrabold text-emerald-500 mt-1">
                {readiness.masteredCardsCount}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">High stability</p>
            </div>

            <div className="rounded-2xl border border-border/60 bg-card/50 p-3.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Weak Spots
              </p>
              <p className="text-lg font-extrabold text-rose-500 mt-1">
                {readiness.weakCardsCount}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Needs drill</p>
            </div>

            <div className="rounded-2xl border border-border/60 bg-card/50 p-3.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Overdue Decay
              </p>
              <p className="text-lg font-extrabold text-amber-500 mt-1">
                {readiness.overdueCardsCount}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Past due date</p>
            </div>
          </div>

          {/* Recommendation Banner & 1-Click Drill Trigger */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-indigo-500" />
                Targeted Recommendation:
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {readiness.recommendation}
              </p>
            </div>

            {readiness.weakCardsCount > 0 ? (
              <Link
                href={`/dashboard/study/review/weak-spots${
                  selectedCourseId !== "all" ? `?courseId=${selectedCourseId}` : ""
                }`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-rose-600/20 hover:scale-[1.02] active:scale-[0.98] transition shrink-0"
              >
                <Zap className="h-3.5 w-3.5 fill-white" />
                <span>Drill Weak Spots ({readiness.weakCardsCount})</span>
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                No Weak Spots Detected!
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Weak-Spots Diagnostic Radar Table */}
      {readiness.weakSpots.length > 0 && (
        <div className="mt-7 border-t border-border/50 pt-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-500" />
              <span>High-Risk Concept Diagnostic</span>
              <span className="rounded-full bg-rose-500/10 text-rose-500 px-2 py-0.5 text-[10px] font-bold">
                {readiness.weakSpots.length} Fragile Concepts
              </span>
            </h3>
            <span className="text-[11px] text-muted-foreground hidden sm:inline">
              Sorted by memory vulnerability
            </span>
          </div>

          <div className="space-y-2.5">
            {readiness.weakSpots.map((item, idx) => (
              <div
                key={item.card.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card/40 p-3.5 hover:border-indigo-500/30 transition-all text-xs"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        item.riskLevel === "critical"
                          ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30"
                          : item.riskLevel === "moderate"
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30"
                          : "bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30"
                      }`}
                    >
                      {item.riskLevel}
                    </span>

                    {item.card.courseTitle && (
                      <span className="text-[10px] font-bold text-muted-foreground truncate">
                        {item.card.courseTitle} &middot; {item.card.topicTitle || "General"}
                      </span>
                    )}
                  </div>

                  <p className="font-semibold text-foreground truncate">
                    {item.card.front}
                  </p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <span className="text-[11px] font-bold text-rose-500">
                      {item.retentionEstimate}% Recall
                    </span>
                    <p className="text-[10px] text-muted-foreground">
                      {item.reason}
                    </p>
                  </div>

                  <Link
                    href={`/dashboard/study/review/${item.card.deckId}`}
                    className="rounded-lg p-2 hover:bg-muted text-muted-foreground hover:text-foreground transition"
                    title="Review this deck"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
