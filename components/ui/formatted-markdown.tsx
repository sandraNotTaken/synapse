"use client";

import React from "react";

interface FormattedMarkdownProps {
  content: string;
  compact?: boolean;
}

const BR_SENTINEL = "§§BR§§";

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/**
 * Strips raw HTML elements (like `<br>`, `<b>`, `<p>`) and stray markdown tokens
 * for plain-text slots such as headings, glossary cards, and Q&A summaries.
 */
export function stripRawHtml(text: string): string {
  if (!text) return "";
  return decodeEntities(
    text
      .replace(/\\n/g, "\n")
      .replace(/\\"/g, '"')
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<\/?[a-zA-Z][^>]*>/g, "")
      .replace(/\*{1,3}/g, "")
      .replace(/_{2,}/g, "")
      .replace(/^#{1,6}\s*/gm, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * Pre-normalizes escaped sequences and inline HTML tags so no literal HTML
 * tags (like `<br>`) ever leak into rendered UI text.
 */
function normalizeSource(raw: string): string {
  const step1 = raw
    .replace(/\\n/g, "\n")
    .replace(/\\"/g, '"')
    .replace(/\r\n/g, "\n")
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<hr\s*\/?>/gi, "\n---\n");

  const lines = step1.split("\n").map((line) => {
    const trimmed = line.trim();
    const isPipeRow =
      trimmed.startsWith("|") || (trimmed.match(/\|/g)?.length ?? 0) >= 2;
    const brReplaced = isPipeRow
      ? line.replace(/<br\s*\/?>/gi, BR_SENTINEL)
      : line.replace(/<br\s*\/?>/gi, "\n");
    // Strip any remaining HTML tags so literal tags never appear as text
    return decodeEntities(brReplaced.replace(/<\/?[a-zA-Z][^>]*>/g, ""));
  });

  return lines.join("\n").replace(/\\/g, "");
}

function renderInline(raw: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex =
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|`([^`\n]+)`/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  const stripStraySymbols = (text: string) =>
    text
      .replace(/\*{1,3}/g, "")
      .replace(/_{2,}/g, "")
      .replace(/<\/?[a-zA-Z][^>]*>/g, "");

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

function isTableSeparatorLine(line: string): boolean {
  const cleaned = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  if (!cleaned.includes("-") || !cleaned.includes("|")) {
    return /^:?-{2,}:?$/.test(cleaned.trim());
  }
  return cleaned
    .split("|")
    .every((cell) => /^\s*:?-{1,}:?\s*$/.test(cell));
}

function isTableRowLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("|")) return true;
  return (trimmed.match(/\|/g)?.length ?? 0) >= 2;
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function renderCellContent(cell: string): React.ReactNode {
  const segments = cell
    .split(BR_SENTINEL)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length <= 1) {
    return renderInline(segments[0] ?? "");
  }

  return (
    <div className="space-y-1.5">
      {segments.map((seg, idx) => (
        <div key={idx} className="leading-relaxed">
          {renderInline(seg)}
        </div>
      ))}
    </div>
  );
}

export default function FormattedMarkdown({
  content,
  compact = false,
}: FormattedMarkdownProps) {
  if (!content) return null;

  const normalized = normalizeSource(content);
  const lines = normalized.split("\n");
  const elements: React.ReactNode[] = [];

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Group consecutive markdown table lines into a single semantic HTML <table>
    if (isTableRowLine(rawLine)) {
      const tableLines: string[] = [];
      while (i < lines.length && isTableRowLine(lines[i])) {
        tableLines.push(lines[i]);
        i++;
      }

      const dataRows = tableLines
        .filter((l) => !isTableSeparatorLine(l))
        .map(splitTableCells)
        .filter((cells) => cells.some((c) => c.length > 0));

      if (dataRows.length > 0) {
        const headerRow = dataRows[0];
        const bodyRows = dataRows.slice(1);
        const colCount = Math.max(
          headerRow.length,
          ...bodyRows.map((r) => r.length)
        );

        elements.push(
          <div
            key={`table-${i}`}
            className="my-4 overflow-x-auto rounded-2xl border border-border/80 bg-card/60 shadow-sm"
          >
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead className="bg-muted/70 text-foreground border-b border-border/80">
                <tr>
                  {Array.from({ length: colCount }).map((_, cIdx) => (
                    <th
                      key={cIdx}
                      className="px-4 py-3 font-bold align-top leading-relaxed min-w-[130px] break-words border-r border-border/40 last:border-r-0"
                    >
                      {renderCellContent(headerRow[cIdx] ?? "")}
                    </th>
                  ))}
                </tr>
              </thead>
              {bodyRows.length > 0 && (
                <tbody className="divide-y divide-border/50">
                  {bodyRows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="transition-colors hover:bg-muted/30"
                    >
                      {Array.from({ length: colCount }).map((_, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-4 py-3 align-top text-foreground/85 leading-relaxed min-w-[130px] break-words border-r border-border/30 last:border-r-0"
                        >
                          {renderCellContent(row[cIdx] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>
        );
      }
      continue;
    }

    const leadingSpaces =
      rawLine.match(/^(\s*)/)?.[1].replace(/\t/g, "  ").length ?? 0;
    const indentLevel = Math.min(2, Math.floor(leadingSpaces / 2));
    const indentClass =
      indentLevel === 2 ? "ml-8" : indentLevel === 1 ? "ml-4" : "";

    if (!trimmed) {
      elements.push(
        <div key={i} className={compact ? "h-1.5" : "h-2.5"} />
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      elements.push(<hr key={i} className="my-3.5 border-border/60" />);
      i++;
      continue;
    }

    // Headings (#, ##, ###, ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].replace(/\s*#+\s*$/, "");
      if (level === 1) {
        elements.push(
          <h2
            key={i}
            className={`font-bold text-foreground border-b border-border/50 pb-1.5 ${
              compact ? "mt-3.5 mb-2 text-sm" : "mt-5 mb-2.5 text-xl"
            }`}
          >
            {renderInline(text)}
          </h2>
        );
      } else if (level === 2) {
        elements.push(
          <h3
            key={i}
            className={`font-bold text-foreground ${
              compact ? "mt-3 mb-1.5 text-[13px]" : "mt-4 mb-2 text-lg"
            }`}
          >
            {renderInline(text)}
          </h3>
        );
      } else {
        elements.push(
          <h4
            key={i}
            className={`font-semibold text-foreground/95 ${
              compact ? "mt-2.5 mb-1 text-xs" : "mt-3.5 mb-1.5 text-base"
            }`}
          >
            {renderInline(text)}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      elements.push(
        <blockquote
          key={i}
          className={`border-l-2 border-indigo-500/40 pl-3.5 italic text-muted-foreground leading-relaxed my-2.5 ${indentClass}`}
        >
          {renderInline(trimmed.slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }

    // Numbered list item
    const orderedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (orderedMatch) {
      elements.push(
        <div
          key={i}
          className={`flex items-start gap-2.5 text-foreground/85 leading-relaxed ${
            compact ? "my-1.5 pl-1" : "my-2 pl-2"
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
      i++;
      continue;
    }

    // Bullet list item
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      elements.push(
        <div
          key={i}
          className={`flex items-start gap-2.5 text-foreground/85 leading-relaxed ${
            compact ? "my-1.5 pl-2" : "my-2 pl-3"
          } ${indentClass}`}
        >
          <span
            aria-hidden="true"
            className="shrink-0 rounded-full bg-indigo-500/80 dark:bg-indigo-400/80 mt-[0.55em] h-1.5 w-1.5"
          />
          <span className="flex-1 min-w-0 break-words">
            {renderInline(bulletMatch[1])}
          </span>
        </div>
      );
      i++;
      continue;
    }

    // Regular paragraph
    const cleanedParagraph = trimmed.replace(/^#{1,6}\s*/, "");
    elements.push(
      <p
        key={i}
        className={`text-foreground/85 leading-relaxed break-words ${
          compact ? "my-2" : "my-2.5"
        } ${indentClass}`}
      >
        {renderInline(cleanedParagraph)}
      </p>
    );
    i++;
  }

  return (
    <div className={compact ? "text-xs space-y-1" : "text-sm space-y-1"}>
      {elements}
    </div>
  );
}
