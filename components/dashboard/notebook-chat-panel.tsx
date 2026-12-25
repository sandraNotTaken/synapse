"use client";

import { useState, useRef, useEffect } from "react";
import {
  MessageSquare,
  Send,
  Loader2,
  BookmarkPlus,
  Sparkles,
  AlertCircle,
  Check,
  Maximize2,
  Minimize2,
  FileText,
  FileDown,
} from "lucide-react";
import FormattedMarkdown from "@/components/ui/formatted-markdown";
import { exportAsDoc, exportAsPdf } from "@/lib/export-document";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface NotebookChatPanelProps {
  topicTitle?: string;
  content: string;
  selectedAttachments: Array<{ id: string; fileName: string }>;
  onPrepareAttachments: () => Promise<void>;
  onSaveToNotes: (markdown: string) => void;
}

const STARTER_PROMPTS = [
  "Top 5 testable exam concepts",
  "How do the key ideas connect?",
  "Find gaps in my notes",
  "Explain the hardest part with an analogy",
];

export default function NotebookChatPanel({
  topicTitle,
  content,
  selectedAttachments,
  onPrepareAttachments,
  onSaveToNotes,
}: NotebookChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedIdx, setSavedIdx] = useState<number | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, loading, isExpanded]);

  useEffect(() => {
    if (!isExpanded) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsExpanded(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isExpanded]);

  const hasNotes = content.replace(/<[^>]*>/g, "").trim().length > 0;
  const activeSources = [
    ...(hasNotes ? ["Your Notes"] : []),
    ...selectedAttachments.map((a) => a.fileName),
  ];

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    setError(null);
    setInput("");
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: "user", content: question },
    ];
    setMessages(nextMessages);
    setLoading(true);

    try {
      await onPrepareAttachments();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          history: messages.slice(-6),
          content,
          attachmentIds: selectedAttachments.map((a) => a.id),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to answer question.");
      }

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.answer },
      ]);
    } catch (err: any) {
      setError(err?.message || "Failed to answer question.");
      setMessages(messages);
      setInput(question);
    } finally {
      setLoading(false);
    }
  };

  const exportTitle = topicTitle ? `${topicTitle} - Notebook` : "Study Note";

  const panelBody = (
    <div
      className={
        isExpanded
          ? "flex h-[90vh] w-full max-w-5xl flex-col rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-2xl space-y-5"
          : "rounded-2xl border border-border bg-card/60 p-5 sm:p-6 space-y-4 backdrop-blur-xl"
      }
    >
      {/* Header */}
      <div className="shrink-0 space-y-2.5 border-b border-border/40 pb-4">
        <div className="flex items-center justify-between gap-3">
          <h3
            className={`font-bold text-foreground flex items-center gap-2 ${
              isExpanded ? "text-lg" : "text-sm"
            }`}
          >
            <MessageSquare className="h-4 w-4 text-indigo-500 shrink-0" />
            Notebook Chat
          </h3>

          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError(null);
                }}
                className="cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground transition"
              >
                Clear Chat
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-label={isExpanded ? "Collapse chat" : "Expand chat"}
              title={isExpanded ? "Collapse (Esc)" : "Expand for easier reading"}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background/70 px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground hover:border-indigo-500/40 hover:text-foreground transition"
            >
              {isExpanded ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Collapse</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Expand</span>
                </>
              )}
            </button>
          </div>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Ask questions grounded directly in your notes and selected Saved Resources, with source citations.
        </p>

        {activeSources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {activeSources.map((src, i) => (
              <span
                key={`${src}-${i}`}
                className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300"
              >
                {src}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Chat Messages or Starter Prompts */}
      {messages.length === 0 ? (
        <div className={isExpanded ? "flex-1 flex flex-col justify-center space-y-4" : "space-y-3"}>
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Suggested Questions
          </p>
          <div className="flex flex-wrap gap-2">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading}
                onClick={() => sendQuestion(prompt)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-xs font-medium text-foreground/85 hover:border-indigo-500/40 hover:bg-indigo-500/10 hover:text-foreground transition disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3 text-indigo-500 shrink-0" />
                <span>{prompt}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div
          ref={listRef}
          className={`overflow-y-auto pr-1 no-scrollbar space-y-4 ${
            isExpanded ? "flex-1 min-h-0" : "max-h-[28rem]"
          }`}
        >
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`rounded-2xl ${
                msg.role === "user"
                  ? "ml-8 sm:ml-16 bg-indigo-600 px-4 py-3 text-white text-xs sm:text-sm font-medium"
                  : "border border-border bg-background/60 p-4 sm:p-5 text-foreground space-y-3.5"
              }`}
            >
              {msg.role === "user" ? (
                <p className="leading-relaxed whitespace-pre-wrap">
                  {msg.content}
                </p>
              ) : (
                <>
                  <FormattedMarkdown content={msg.content} compact={!isExpanded} />
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/50 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        onSaveToNotes(msg.content);
                        setSavedIdx(idx);
                        setTimeout(() => setSavedIdx(null), 2000);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:border-indigo-500/40 transition"
                    >
                      {savedIdx === idx ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          Saved as Note
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3.5 w-3.5 text-indigo-500" />
                          Save as Note
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAsPdf(exportTitle, msg.content)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:border-rose-500/40 transition"
                      title="Save answer as PDF"
                    >
                      <FileDown className="h-3.5 w-3.5 text-rose-500" />
                      Save as PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAsDoc(exportTitle, msg.content)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:border-blue-500/40 transition"
                      title="Save answer as Word document"
                    >
                      <FileText className="h-3.5 w-3.5 text-blue-500" />
                      Save as Doc
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}

          {loading && (
            <div className="mr-8 flex items-center gap-2 rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-4 text-xs text-indigo-500">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>Searching your sources...</span>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="shrink-0 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-500">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="shrink-0 flex items-center gap-2 pt-1"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything about your notes or saved files..."
          disabled={loading}
          className="flex-1 rounded-xl border border-border bg-background px-4 py-3 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:border-indigo-500 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-3 text-white transition disabled:opacity-40 shrink-0"
          aria-label="Send question"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>
    </div>
  );

  if (isExpanded) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notebook Chat"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6 backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsExpanded(false);
        }}
      >
        {panelBody}
      </div>
    );
  }

  return panelBody;
}
