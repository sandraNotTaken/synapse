"use client";

import { useState, useTransition, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Sparkles, Brain, GraduationCap, X, AlertTriangle, Upload, Volume2, VolumeX } from "lucide-react";
import TopicEditor from "./topic-editor";
import AIToolbar from "./ai-toolbar";
import ExamPanel from "./exam-panel";
import FeynmanPanel from "./feynman-panel";
import PDFUploadButton from "./pdf-upload-button";
import DocumentScannerModal from "./document-scanner-modal";
import TopicAttachmentsPanel, {
  TopicAttachmentItem,
} from "./topic-attachments-panel";
import StudyGuideModal, { StudyGuideData } from "./study-guide-modal";
import NotebookChatPanel from "./notebook-chat-panel";
import FormattedMarkdown from "@/components/ui/formatted-markdown";
import { extractPdfText } from "@/lib/document-extract";
import { markdownToExportHtml } from "@/lib/export-document";
import { logStudySession } from "@/app/dashboard/study/actions";

interface TopicWorkspaceProps {
  topicId: string;
  initialContent: string;
  topicTitle: string;
  courseId: string;
  courseTitle: string;
  initialAttachments?: TopicAttachmentItem[];
}

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export default function TopicWorkspace({
  topicId,
  initialContent,
  topicTitle,
  courseId,
  courseTitle,
  initialAttachments = [],
}: TopicWorkspaceProps) {
  const [content, setContent] = useState(initialContent);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [attachments, setAttachments] =
    useState<TopicAttachmentItem[]>(initialAttachments);
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState<string[]>(
    []
  );

  // Log study session duration periodically while active in workspace
  useEffect(() => {
    let activeSeconds = 0;
    const interval = setInterval(async () => {
      if (document.hasFocus()) {
        activeSeconds += 10;
        if (activeSeconds >= 60) {
          try {
            await logStudySession(60);
            activeSeconds = 0; // reset
          } catch (err) {
            console.error("Failed to log workspace heartbeat session:", err);
          }
        }
      }
    }, 10000); // Check every 10 seconds

    return () => {
      clearInterval(interval);
      if (activeSeconds >= 10) {
        logStudySession(activeSeconds).catch((err) =>
          console.error("Failed to log final workspace session:", err)
        );
      }
    };
  }, []);

  // AI tools states
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Summary / Study Guide Modal state
  const [summary, setSummary] = useState<string | null>(null);
  const [summaryGuide, setSummaryGuide] = useState<StudyGuideData | null>(null);
  const [summarySources, setSummarySources] = useState<string[]>([]);

  // Tutor Explanation panel state
  const [explanation, setExplanation] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const toggleSpeech = () => {
    if (typeof window === "undefined") return;
    
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    } else {
      if (!explanation) return;
      const plainText = explanation
        .replace(/[#*`_~]/g, "")
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1");
      
      const utterance = new SpeechSynthesisUtterance(plainText);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
      setIsSpeaking(true);
    }
  };

  const handleCloseExplanation = () => {
    if (typeof window !== "undefined") {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setExplanation(null);
  };

  // Clean up audio speech on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined") {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Flashcards generation state
  const [flashcardSuccess, setFlashcardSuccess] = useState<{
    deckId: string;
    message: string;
  } | null>(null);

  // Quiz State
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[] | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [showQuizResults, setShowQuizResults] = useState(false);
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);

  const toggleAttachmentSelect = (id: string) => {
    setSelectedAttachmentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const ensurePdfAttachmentsExtracted = async (ids: string[]) => {
    const pendingPdfs = attachments.filter(
      (att) =>
        ids.includes(att.id) &&
        !att.hasExtractedText &&
        (att.mimeType === "application/pdf" ||
          att.fileName.toLowerCase().endsWith(".pdf"))
    );

    for (const att of pendingPdfs) {
      try {
        const fileRes = await fetch(att.url);
        if (!fileRes.ok) continue;
        const blob = await fileRes.blob();
        const file = new File([blob], att.fileName, {
          type: att.mimeType || "application/pdf",
        });
        const extractedText = await extractPdfText(file);
        if (extractedText) {
          await fetch(`/api/uploads/${att.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ extractedText }),
          });
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === att.id ? { ...item, hasExtractedText: true } : item
            )
          );
        }
      } catch (err) {
        console.error("Failed to extract PDF attachment text:", att.fileName, err);
      }
    }
  };

  // Action: Generate Study Guide
  async function triggerSummarize() {
    setLoadingAction("summarize");
    setErrorMessage(null);
    setSummary(null);
    setSummaryGuide(null);
    setSummarySources([]);
    try {
      await ensurePdfAttachmentsExtracted(selectedAttachmentIds);
      const res = await fetch("/api/ai/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, attachmentIds: selectedAttachmentIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate study guide.");
      setSummary(data.summary);
      setSummaryGuide(data.studyGuide ?? null);
      setSummarySources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setLoadingAction(null);
    }
  }

  // Action: Tutor Explanation
  async function triggerExplain() {
    setLoadingAction("explain");
    setErrorMessage(null);
    setExplanation(null);
    try {
      await ensurePdfAttachmentsExtracted(selectedAttachmentIds);
      const res = await fetch("/api/ai/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, attachmentIds: selectedAttachmentIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate explanation.");
      setExplanation(data.explanation);
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setLoadingAction(null);
    }
  }

  // Action: Generate Flashcards
  async function triggerFlashcards(count: number, difficulty: string) {
    setLoadingAction("flashcards");
    setErrorMessage(null);
    setFlashcardSuccess(null);
    try {
      await ensurePdfAttachmentsExtracted(selectedAttachmentIds);
      const res = await fetch("/api/ai/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          topicId,
          count,
          difficulty,
          attachmentIds: selectedAttachmentIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate flashcards.");
      setFlashcardSuccess({
        deckId: data.deckId,
        message: data.message,
      });
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setLoadingAction(null);
    }
  }

  // Action: Generate Quiz
  async function triggerQuiz(count: number, difficulty: string) {
    setLoadingAction("quiz");
    setErrorMessage(null);
    setQuizQuestions(null);
    setSelectedAnswers({});
    setShowQuizResults(false);
    setActiveQuestionIndex(0);
    try {
      await ensurePdfAttachmentsExtracted(selectedAttachmentIds);
      const res = await fetch("/api/ai/quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          count,
          difficulty,
          attachmentIds: selectedAttachmentIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate quiz.");
      setQuizQuestions(data.questions);
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setLoadingAction(null);
    }
  }

  // Append Summary to notes
  function appendSummaryToNotes() {
    if (!summary) return;
    const formattedSummary = `
      <hr />
      <h2>Notes Summary</h2>
      ${markdownToExportHtml(summary)}
    `;
    setContent((prev) => prev + formattedSummary);
    setSummary(null);
  }

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Back button */}
      <Link
        href={`/dashboard/courses/${courseId}`}
        className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to {courseTitle}
      </Link>

      {/* Main layout */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left Notes column */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-foreground">
                {topicTitle}
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Write notes, organize your ideas, and study faster.
              </p>
            </div>

            <button
              onClick={() => setScannerOpen(true)}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 transition shrink-0"
            >
              <Upload className="h-4 w-4" />
              <span>Scan PDF / Image Notes</span>
            </button>
          </div>

          <div className="rounded-2xl border border-border bg-card/80 p-6 sm:p-8 shadow-xl backdrop-blur-sm">
            <TopicEditor
              topicId={topicId}
              value={content}
              onChange={setContent}
            />
          </div>

          <TopicAttachmentsPanel
            topicId={topicId}
            attachments={attachments}
            selectedIds={selectedAttachmentIds}
            onToggleSelect={toggleAttachmentSelect}
            onAdded={(item) => {
              setAttachments((prev) => [item, ...prev]);
              setSelectedAttachmentIds((prev) =>
                prev.includes(item.id) ? prev : [...prev, item.id]
              );
            }}
            onRemoved={(id) => {
              setAttachments((prev) => prev.filter((item) => item.id !== id));
              setSelectedAttachmentIds((prev) =>
                prev.filter((item) => item !== id)
              );
            }}
          />

          <NotebookChatPanel
            topicTitle={topicTitle}
            content={content}
            selectedAttachments={attachments
              .filter((att) => selectedAttachmentIds.includes(att.id))
              .map((att) => ({ id: att.id, fileName: att.fileName }))}
            onPrepareAttachments={() =>
              ensurePdfAttachmentsExtracted(selectedAttachmentIds)
            }
            onSaveToNotes={(markdown) => {
              const htmlText = markdownToExportHtml(markdown);
              setContent((prev) => `${prev}<hr />${htmlText}`);
            }}
          />
        </div>

        {/* Right Sidebar - Study Tools */}
        <div className="lg:col-span-5 xl:col-span-4">
          <div className="sticky top-20 space-y-6 max-h-[calc(100vh-6rem)] overflow-y-auto no-scrollbar pr-0.5">
            {selectedAttachmentIds.length > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  Referencing {selectedAttachmentIds.length} saved{" "}
                  {selectedAttachmentIds.length === 1 ? "resource" : "resources"}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedAttachmentIds([])}
                  className="cursor-pointer text-[10px] underline hover:opacity-80"
                >
                  Clear
                </button>
              </div>
            )}

            <AIToolbar
              onSummarize={triggerSummarize}
              onExplain={triggerExplain}
              onFlashcards={triggerFlashcards}
              onQuiz={triggerQuiz}
              loading={loadingAction}
            />

            {/* Practice Exam Promo Card */}
            <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl space-y-4">
              <div className="flex items-center gap-2 border-b border-border/40 pb-3">
                <GraduationCap className="h-5 w-5 text-indigo-500" />
                <h3 className="text-sm font-bold text-foreground">Practice Exam</h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Test your knowledge with a custom 4-question MCQ mock exam generated specifically from your notes to verify your active recall retention.
              </p>
              <Link
                href={`/dashboard/topics/${topicId}/exam`}
                className="w-full text-center rounded-xl bg-indigo-600 hover:bg-indigo-500 py-2.5 text-xs font-bold text-white transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-indigo-600/10"
              >
                <Sparkles className="h-4 w-4" />
                Open Exam Workspace
              </Link>
            </div>

            {/* PDF-to-Deck Generator */}
            <PDFUploadButton topicId={topicId} />

            {/* Feynman Technique Evaluation Panel */}
            <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
              <FeynmanPanel topicTitle={topicTitle} />
            </div>
          </div>
        </div>
      </div>

      {/* Floating status error banners */}
      {errorMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex max-w-md items-center gap-3 rounded-2xl border border-rose-500/20 bg-rose-950/80 p-4 text-rose-200 shadow-2xl backdrop-blur">
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
          <p className="text-sm">{errorMessage}</p>
          <button
            onClick={() => setErrorMessage(null)}
            className="ml-auto cursor-pointer rounded-lg p-1 text-rose-400 hover:bg-rose-900/50 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Study Guide & Audio Overview Modal */}
      {summary && (
        <StudyGuideModal
          summary={summary}
          studyGuide={summaryGuide}
          sources={summarySources}
          onClose={() => {
            setSummary(null);
            setSummaryGuide(null);
            setSummarySources([]);
          }}
          onAppendToNotes={appendSummaryToNotes}
          onGenerateFlashcards={() => triggerFlashcards(10, "intermediate")}
        />
      )}

      {/* Explain Tutor Slide-out Panel */}
      {explanation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tutor-modal-title"
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
        >
          <div className="h-full w-full max-w-lg border-l border-border bg-card shadow-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-indigo-500 dark:text-indigo-400" />
                <h3 id="tutor-modal-title" className="font-semibold text-foreground text-lg">Tutor Explanation</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleSpeech}
                  aria-label={isSpeaking ? "Mute explanation" : "Read explanation aloud"}
                  className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition flex items-center justify-center"
                >
                  {isSpeaking ? (
                    <VolumeX className="h-5 w-5 text-indigo-500 dark:text-indigo-400 animate-pulse" />
                  ) : (
                    <Volume2 className="h-5 w-5" />
                  )}
                </button>
                <button
                  onClick={handleCloseExplanation}
                  aria-label="Close tutor explanation"
                  className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 text-foreground">
              <FormattedMarkdown content={explanation} />
            </div>
            <div className="border-t border-border bg-muted/40 px-6 py-4 flex justify-end">
              <button
                onClick={handleCloseExplanation}
                className="cursor-pointer rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-muted"
              >
                Close Tutor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Flashcards Success Modal */}
      {flashcardSuccess && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="flashcard-success-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-border bg-card p-6 shadow-2xl text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Brain className="h-6 w-6" />
            </div>
            <h3 id="flashcard-success-modal-title" className="text-xl font-bold text-foreground">Flashcards Ready!</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">{flashcardSuccess.message}</p>
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => setFlashcardSuccess(null)}
                className="flex-1 cursor-pointer rounded-xl border border-border bg-card py-2.5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Done
              </button>
              <Link
                href={`/dashboard/study/review/${flashcardSuccess.deckId}`}
                className="flex-1 cursor-pointer rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 text-center"
              >
                Review Cards
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Quiz Modal */}
      {quizQuestions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quiz-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-xl overflow-hidden rounded-3xl border border-border bg-card shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-indigo-500 dark:text-indigo-400" />
                <h3 id="quiz-modal-title" className="font-semibold text-foreground text-lg">Interactive Quiz</h3>
              </div>
              <button
                onClick={() => setQuizQuestions(null)}
                aria-label="Close quiz dialog"
                className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={20} />
              </button>
            </div>

            {/* Quiz content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {!showQuizResults ? (
                <>
                  <div className="flex justify-between items-center text-xs text-muted-foreground">
                    <span>Question {activeQuestionIndex + 1} of {quizQuestions.length}</span>
                    <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 font-medium text-indigo-600 dark:text-indigo-400">
                      Active
                    </span>
                  </div>

                  <h4 className="text-lg font-bold text-foreground leading-relaxed">
                    {quizQuestions[activeQuestionIndex].question}
                  </h4>

                  <div className="space-y-3 pt-2">
                    {quizQuestions[activeQuestionIndex].options.map((option, optIdx) => {
                      const isSelected = selectedAnswers[activeQuestionIndex] === optIdx;
                      return (
                        <button
                          key={optIdx}
                          onClick={() => {
                            setSelectedAnswers((prev) => ({
                              ...prev,
                              [activeQuestionIndex]: optIdx,
                            }));
                          }}
                          className={`w-full text-left rounded-2xl border p-4 text-sm font-medium transition cursor-pointer ${
                            isSelected
                              ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-white"
                              : "border-border bg-card text-muted-foreground hover:border-indigo-500/30 hover:bg-muted"
                          }`}
                        >
                          <span className="inline-block w-6 text-indigo-600 dark:text-indigo-400 font-bold">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="space-y-6">
                  {(() => {
                    const rightCount = quizQuestions.filter(
                      (q, idx) => selectedAnswers[idx] === q.correctIndex
                    ).length;
                    const skippedCount = quizQuestions.filter(
                      (_, idx) => selectedAnswers[idx] === undefined
                    ).length;
                    const wrongCount =
                      quizQuestions.length - rightCount - skippedCount;
                    const answeredCount = rightCount + wrongCount;
                    const pct =
                      answeredCount > 0
                        ? Math.round((rightCount / answeredCount) * 100)
                        : null;

                    return (
                      <div className="text-center py-2 space-y-4">
                        <div className="space-y-1">
                          <h4 className="text-2xl font-black text-foreground">
                            Quiz Completed!
                          </h4>
                          <p className="text-xs text-muted-foreground">
                            {pct !== null ? (
                              <>
                                Accuracy:{" "}
                                <strong className="text-indigo-600 dark:text-indigo-400">
                                  {pct}%
                                </strong>{" "}
                                ({rightCount} of {answeredCount} answered &middot; excludes {skippedCount} skipped)
                              </>
                            ) : (
                              "All questions were skipped."
                            )}
                          </p>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
                              Right
                            </span>
                            <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                              {rightCount}
                            </span>
                          </div>
                          <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 block">
                              Wrong
                            </span>
                            <span className="text-xl font-black text-rose-600 dark:text-rose-400">
                              {wrongCount}
                            </span>
                          </div>
                          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 block">
                              Skipped
                            </span>
                            <span className="text-xl font-black text-amber-600 dark:text-amber-400">
                              {skippedCount}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="space-y-4 border-t border-border pt-6">
                    {quizQuestions.map((q, idx) => {
                      const selected = selectedAnswers[idx];
                      const isSkipped = selected === undefined;
                      const isCorrect =
                        !isSkipped && selected === q.correctIndex;
                      return (
                        <div
                          key={idx}
                          className={`space-y-2 rounded-2xl border p-4 ${
                            isCorrect
                              ? "border-emerald-500/25 bg-emerald-500/[0.03]"
                              : isSkipped
                              ? "border-amber-500/25 bg-amber-500/[0.03]"
                              : "border-rose-500/25 bg-rose-500/[0.03]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-bold text-foreground text-sm">
                              {idx + 1}. {q.question}
                            </p>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                                isCorrect
                                  ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                  : isSkipped
                                  ? "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                  : "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {isCorrect
                                ? "Right"
                                : isSkipped
                                ? "Skipped"
                                : "Wrong"}
                            </span>
                          </div>
                          <div className="text-xs space-y-1">
                            {isSkipped ? (
                              <p className="text-amber-600 dark:text-amber-400 font-medium">
                                Skipped &mdash; not marked right or wrong.
                              </p>
                            ) : (
                              <p
                                className={
                                  isCorrect
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-rose-600 dark:text-rose-400"
                                }
                              >
                                Your Answer: {q.options[selected]}
                              </p>
                            )}
                            {!isCorrect && (
                              <p className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                Correct: {q.options[q.correctIndex]}
                              </p>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-2 bg-muted/40 p-3 rounded-xl border border-border italic">
                            {q.explanation}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Quiz Footer controls */}
            <div className="border-t border-border bg-muted/40 px-6 py-4 flex flex-wrap items-center justify-between gap-2">
              {!showQuizResults ? (
                <>
                  <button
                    disabled={activeQuestionIndex === 0}
                    onClick={() => setActiveQuestionIndex((prev) => prev - 1)}
                    className="cursor-pointer rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:pointer-events-none"
                  >
                    Previous
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAnswers((prev) => {
                          const copy = { ...prev };
                          delete copy[activeQuestionIndex];
                          return copy;
                        });
                        if (activeQuestionIndex < quizQuestions.length - 1) {
                          setActiveQuestionIndex((prev) => prev + 1);
                        } else {
                          setShowQuizResults(true);
                        }
                      }}
                      className="cursor-pointer rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
                    >
                      Skip
                    </button>

                    {activeQuestionIndex < quizQuestions.length - 1 ? (
                      <button
                        disabled={selectedAnswers[activeQuestionIndex] === undefined}
                        onClick={() => setActiveQuestionIndex((prev) => prev + 1)}
                        className="cursor-pointer rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        Next Question
                      </button>
                    ) : (
                      <button
                        onClick={() => setShowQuizResults(true)}
                        className="cursor-pointer rounded-xl bg-green-600 px-5 py-2 text-sm font-semibold text-white hover:bg-green-500"
                      >
                        Submit Quiz
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <button
                  onClick={() => setQuizQuestions(null)}
                  className="w-full cursor-pointer rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 text-center"
                >
                  Done Quiz
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PDF / Image Document Scanner Modal */}
      <DocumentScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onExtractedText={(text) => {
          const htmlText = markdownToExportHtml(text);
          setContent((prev) => prev + htmlText);
        }}
      />
    </main>
  );
}
