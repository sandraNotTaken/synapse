"use client";

import { useEffect, useState } from "react";
import {
  FileText,
  X,
  Copy,
  Check,
  Volume2,
  Square,
  Sparkles,
  BookOpen,
  HelpCircle,
  Brain,
  ChevronDown,
  ChevronUp,
  Headphones,
} from "lucide-react";
import FormattedMarkdown, { stripRawHtml } from "@/components/ui/formatted-markdown";

export interface StudyGuideData {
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

interface StudyGuideModalProps {
  summary: string;
  studyGuide: StudyGuideData | null;
  sources: string[];
  onClose: () => void;
  onAppendToNotes: () => void;
  onGenerateFlashcards?: () => void;
}

type GuideTab = "briefing" | "glossary" | "qa";

export default function StudyGuideModal({
  summary,
  studyGuide,
  sources,
  onClose,
  onAppendToNotes,
  onGenerateFlashcards,
}: StudyGuideModalProps) {
  const [activeTab, setActiveTab] = useState<GuideTab>("briefing");
  const [copied, setCopied] = useState(false);
  const [revealedQuestions, setRevealedQuestions] = useState<number[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechRate, setSpeechRate] = useState<1 | 1.25 | 1.5>(1);

  const stopAudio = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  const handleClose = () => {
    stopAudio();
    onClose();
  };

  const toggleAudioOverview = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    if (isSpeaking) {
      stopAudio();
      return;
    }

    const rawScript =
      studyGuide?.audioScript?.trim() ||
      summary
        .replace(/[#*`_~]/g, "")
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1");

    if (!rawScript) return;

    const utterance = new SpeechSynthesisUtterance(rawScript);
    utterance.rate = speechRate;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setIsSpeaking(true);
  };

  const cycleSpeechRate = () => {
    const next: 1 | 1.25 | 1.5 =
      speechRate === 1 ? 1.25 : speechRate === 1.25 ? 1.5 : 1;
    setSpeechRate(next);
    if (isSpeaking) {
      stopAudio();
    }
  };

  const toggleQuestion = (idx: number) => {
    setRevealedQuestions((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const allQuestions = studyGuide?.examQuestions ?? [];
  const allRevealed =
    allQuestions.length > 0 && revealedQuestions.length === allQuestions.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="summary-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="shrink-0 border-b border-border px-5 sm:px-6 py-4 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="rounded-xl bg-indigo-500/10 p-2 text-indigo-500 shrink-0">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="summary-modal-title"
                  className="font-bold text-foreground text-base sm:text-lg truncate"
                >
                  {stripRawHtml(studyGuide?.title || "Study Guide")}
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Grounded Notebook Briefing
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close study guide"
              className="cursor-pointer rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition shrink-0"
            >
              <X size={20} />
            </button>
          </div>

          {sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
                Sources:
              </span>
              {sources.map((src, i) => (
                <span
                  key={`${src}-${i}`}
                  className="inline-flex items-center rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300"
                >
                  {src}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Built-in Offline Audio Overview Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-indigo-500/[0.05] px-5 sm:px-6 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Headphones className="h-4 w-4 text-indigo-500 shrink-0" />
            <span>Audio Overview</span>
            <span className="hidden sm:inline text-[11px] font-normal text-muted-foreground">
              — listen to a spoken walkthrough of your sources
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cycleSpeechRate}
              className="cursor-pointer rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground transition"
              title="Playback speed"
            >
              {speechRate}x
            </button>
            <button
              type="button"
              onClick={toggleAudioOverview}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                isSpeaking
                  ? "bg-rose-600 text-white hover:bg-rose-500"
                  : "bg-indigo-600 text-white hover:bg-indigo-500"
              }`}
            >
              {isSpeaking ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  Stop
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Play Brief
                </>
              )}
            </button>
          </div>
        </div>

        {/* Tabs */}
        {studyGuide && (
          <div className="shrink-0 flex items-center gap-1 border-b border-border/60 bg-muted/20 px-5 sm:px-6 py-2">
            {(
              [
                { id: "briefing", label: "Briefing", icon: Sparkles },
                {
                  id: "glossary",
                  label: `Glossary (${studyGuide.glossary.length})`,
                  icon: BookOpen,
                },
                {
                  id: "qa",
                  label: `Self-Check (${studyGuide.examQuestions.length})`,
                  icon: HelpCircle,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 no-scrollbar">
          {!studyGuide ? (
            <FormattedMarkdown content={summary} />
          ) : activeTab === "briefing" ? (
            <>
              <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/[0.06] p-4 sm:p-5 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Executive Overview
                </p>
                <p className="text-sm text-foreground/90 leading-relaxed">
                  {stripRawHtml(studyGuide.executiveOverview)}
                </p>
              </div>

              <div className="space-y-4">
                {studyGuide.keyTakeaways.map((section, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-border bg-background/40 p-4 sm:p-5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-foreground">
                        {stripRawHtml(section.heading)}
                      </h4>
                      {section.source && (
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          {stripRawHtml(section.source)}
                        </span>
                      )}
                    </div>
                    <ul className="space-y-2 pl-1">
                      {section.points.map((pt, pIdx) => (
                        <li
                          key={pIdx}
                          className="flex items-start gap-2.5 text-sm text-foreground/85 leading-relaxed"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500"
                          />
                          <span className="flex-1 min-w-0">{stripRawHtml(pt)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          ) : activeTab === "glossary" ? (
            studyGuide.glossary.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {studyGuide.glossary.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-border bg-background/40 p-4 space-y-1.5"
                  >
                    <h4 className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                      {stripRawHtml(item.term)}
                    </h4>
                    <p className="text-xs text-foreground/85 leading-relaxed">
                      {stripRawHtml(item.definition)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground text-center py-8">
                No glossary terms were extracted for this source.
              </p>
            )
          ) : (
            <div className="space-y-3">
              {allQuestions.length > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedQuestions(
                        allRevealed ? [] : allQuestions.map((_, i) => i)
                      )
                    }
                    className="cursor-pointer text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    {allRevealed ? "Hide All Answers" : "Reveal All Answers"}
                  </button>
                </div>
              )}

              {allQuestions.map((qa, idx) => {
                const isOpen = revealedQuestions.includes(idx);
                return (
                  <div
                    key={idx}
                    className="rounded-2xl border border-border bg-background/40 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleQuestion(idx)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left hover:bg-muted/40 transition"
                    >
                      <span className="text-sm font-semibold text-foreground leading-snug">
                        {idx + 1}. {stripRawHtml(qa.question)}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="border-t border-border/60 bg-indigo-500/[0.04] px-4 py-3 text-xs text-foreground/85 leading-relaxed">
                        {stripRawHtml(qa.answer)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/40 px-5 sm:px-6 py-4">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(summary);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs sm:text-sm font-semibold text-foreground transition hover:bg-muted"
          >
            {copied ? (
              <Check size={16} className="text-emerald-500" />
            ) : (
              <Copy size={16} />
            )}
            {copied ? "Copied!" : "Copy Summary"}
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            {onGenerateFlashcards && (
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onGenerateFlashcards();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-300 transition hover:bg-indigo-500/20"
              >
                <Brain className="h-4 w-4" />
                Create Flashcards
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopAudio();
                onAppendToNotes();
              }}
              className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition hover:bg-indigo-500"
            >
              Append to Notes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
