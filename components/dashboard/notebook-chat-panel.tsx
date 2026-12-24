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
} from "lucide-react";
import FormattedMarkdown from "@/components/ui/formatted-markdown";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface NotebookChatPanelProps {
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
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, loading]);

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
      // Restore the question so the student can retry
      setMessages(messages);
      setInput(question);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-card/60 p-5 sm:p-6 space-y-4 backdrop-blur-xl">
      {/* Header */}
      <div className="space-y-2 border-b border-border/40 pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-indigo-500" />
            Notebook AI Chat
          </h3>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError(null);
              }}
              className="cursor-pointer text-[11px] font-semibold text-muted-foreground hover:text-foreground transition"
            >
              Clear Chat
            </button>
          )}
        </div>

        <p className="text-[11px] text-muted-foreground">
          Ask grounded questions answered directly from your notes and selected Saved Resources, with source citations.
        </p>

        {activeSources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {activeSources.map((src, i) => (
              <span
                key={`${src}-${i}`}
                className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300"
              >
                {src}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Chat Messages or Starter Prompts */}
      {messages.length === 0 ? (
        <div className="space-y-2.5">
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
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background/60 px-3 py-2 text-xs font-medium text-foreground/85 hover:border-indigo-500/40 hover:bg-indigo-500/10 hover:text-foreground transition disabled:opacity-50"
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
          className="max-h-96 overflow-y-auto space-y-3 pr-1 no-scrollbar"
        >
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`rounded-2xl p-3.5 text-xs ${
                msg.role === "user"
                  ? "ml-8 bg-indigo-600 text-white font-medium"
                  : "mr-4 border border-border bg-background/60 text-foreground space-y-2.5"
              }`}
            >
              {msg.role === "user" ? (
                <p className="leading-relaxed whitespace-pre-wrap">
                  {msg.content}
                </p>
              ) : (
                <>
                  <FormattedMarkdown content={msg.content} compact />
                  <div className="flex justify-end border-t border-border/40 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSaveToNotes(msg.content);
                        setSavedIdx(idx);
                        setTimeout(() => setSavedIdx(null), 2000);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[10px] font-bold text-muted-foreground hover:text-foreground hover:border-indigo-500/40 transition"
                    >
                      {savedIdx === idx ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" />
                          Saved to Notes
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3 w-3 text-indigo-500" />
                          Save to Notes
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}

          {loading && (
            <div className="mr-4 flex items-center gap-2 rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-3.5 text-xs text-indigo-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>Searching your sources...</span>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-500">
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
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything about your notes or saved files..."
          disabled={loading}
          className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-indigo-500 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2.5 text-white transition disabled:opacity-40 shrink-0"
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
}
