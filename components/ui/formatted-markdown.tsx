"use client";

import React from "react";

interface FormattedMarkdownProps {
  content: string;
  compact?: boolean;
}

/**
 * Cleans stray markdown tokens (unmatched asterisks, hashes, underscores)
 * while converting inline emphasis, code, and links to styled React elements.
 */
function renderInline(raw: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: [label](url) | **bold** | __bold__ | *italic* | _italic_ | `code`
  const tokenRegex =
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|`([^`\n]+)`/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  const stripStraySymbols = (text: string) =>
    text.replace(/\*{1,3}/g, "").replace(/_{2,}/g, "");

  while ((match = tokenRegex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const plain = stripStraySymbols(raw.slice(lastIndex, match.index));
      if (plain) nodes.push(plain);
    }

    if (match[1] && match[2]) {
      nodes.push(
        <a
          key={keyIdx++}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-indigo-600 dark:text-indigo-400 underline font-medium hover:opacity-80"
        >
          {stripStraySymbols(match[1])}
        </a>
      );
    } else if (match[3] || match[4]) {
      nodes.push(
        <strong key={keyIdx++} className="font-semibold text-foreground">
          {stripStraySymbols(match[3] || match[4])}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <em key={keyIdx++} className="italic text-foreground/90">
          {stripStraySymbols(match[5])}
        </em>
      );
    } else if (match[6]) {
      nodes.push(
        <code
          key={keyIdx++}
          className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.9em] text-indigo-600 dark:text-indigo-300"
        >
          {match[6]}
        </code>
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < raw.length) {
    const tail = stripStraySymbols(raw.slice(lastIndex));
    if (tail) nodes.push(tail);
  }

  return nodes;
}

export default function FormattedMarkdown({
  content,
  compact = false,
}: FormattedMarkdownProps) {
  if (!content) return null;

  const normalized = content
    .replace(/\\n/g, "\n")
    .replace(/\\"/g, '"')
    .replace(/\\/g, "")
    .replace(/\r\n/g, "\n");

  const lines = normalized.split("\n");
  const elements: React.ReactNode[] = [];

  lines.forEach((rawLine, idx) => {
    const leadingSpaces = rawLine.match(/^(\s*)/)?.[1].replace(/\t/g, "  ").length ?? 0;
    const indentLevel = Math.min(2, Math.floor(leadingSpaces / 2));
    const indentClass =
      indentLevel === 2 ? "ml-8" : indentLevel === 1 ? "ml-4" : "";
    const trimmed = rawLine.trim();

    if (!trimmed) {
      elements.push(
        <div key={idx} className={compact ? "h-1.5" : "h-2.5"} />
      );
      return;
    }

    // Horizontal rule
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      elements.push(<hr key={idx} className="my-3 border-border/60" />);
      return;
    }

    // Markdown table separator line (skip raw | --- | rows)
    if (/^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed)) {
      return;
    }

    // Markdown table content row -> clean spaced inline cells
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const cells = trimmed
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells.length > 0) {
        elements.push(
          <div
            key={idx}
            className="grid gap-2 rounded-lg bg-muted/40 px-3 py-1.5 my-1 text-foreground/85"
            style={{
              gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))`,
            }}
          >
            {cells.map((cell, cIdx) => (
              <span key={cIdx} className="min-w-0 break-words leading-relaxed">
                {renderInline(cell)}
              </span>
            ))}
          </div>
        );
      }
      return;
    }

    // Headings (#, ##, ###, ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].replace(/\s*#+\s*$/, "");
      if (level === 1) {
        elements.push(
          <h2
            key={idx}
            className={`font-bold text-foreground border-b border-border/50 pb-1.5 ${
              compact ? "mt-3 mb-1.5 text-sm" : "mt-5 mb-2.5 text-xl"
            }`}
          >
            {renderInline(text)}
          </h2>
        );
      } else if (level === 2) {
        elements.push(
          <h3
            key={idx}
            className={`font-bold text-foreground ${
              compact ? "mt-3 mb-1 text-[13px]" : "mt-4 mb-2 text-lg"
            }`}
          >
            {renderInline(text)}
          </h3>
        );
      } else {
        elements.push(
          <h4
            key={idx}
            className={`font-semibold text-foreground/95 ${
              compact ? "mt-2.5 mb-1 text-xs" : "mt-3.5 mb-1.5 text-base"
            }`}
          >
            {renderInline(text)}
          </h4>
        );
      }
      return;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      elements.push(
        <blockquote
          key={idx}
          className={`border-l-2 border-indigo-500/40 pl-3 italic text-muted-foreground leading-relaxed my-2 ${indentClass}`}
        >
          {renderInline(trimmed.slice(2))}
        </blockquote>
      );
      return;
    }

    // Numbered list item (e.g. "1. Item")
    const orderedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (orderedMatch) {
      elements.push(
        <div
          key={idx}
          className={`flex items-start gap-2.5 text-foreground/85 leading-relaxed ${
            compact ? "my-1.5 pl-1" : "my-1.5 pl-2"
          } ${indentClass}`}
        >
          <span className="shrink-0 font-bold text-indigo-600 dark:text-indigo-400 tabular-nums min-w-[1.25rem]">
            {orderedMatch[1]}.
          </span>
          <span className="flex-1 min-w-0 break-words">
            {renderInline(orderedMatch[2])}
          </span>
        </div>
      );
      return;
    }

    // Bullet list item (-, *, •)
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      elements.push(
        <div
          key={idx}
          className={`flex items-start gap-2.5 text-foreground/85 leading-relaxed ${
            compact ? "my-1.5 pl-2" : "my-1.5 pl-3"
          } ${indentClass}`}
        >
          <span
            aria-hidden="true"
            className={`shrink-0 rounded-full bg-indigo-500/80 dark:bg-indigo-400/80 ${
              compact ? "mt-[0.55em] h-1.5 w-1.5" : "mt-[0.55em] h-1.5 w-1.5"
            }`}
          />
          <span className="flex-1 min-w-0 break-words">
            {renderInline(bulletMatch[1])}
          </span>
        </div>
      );
      return;
    }

    // Regular paragraph (strip any stray leading # tokens)
    const cleanedParagraph = trimmed.replace(/^#{1,6}\s*/, "");
    elements.push(
      <p
        key={idx}
        className={`text-foreground/85 leading-relaxed break-words ${
          compact ? "my-1.5" : "my-2"
        } ${indentClass}`}
      >
        {renderInline(cleanedParagraph)}
      </p>
    );
  });

  return (
    <div className={compact ? "text-xs space-y-0.5" : "text-sm space-y-0.5"}>
      {elements}
    </div>
  );
}
