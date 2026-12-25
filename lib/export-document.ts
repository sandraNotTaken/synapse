"use client";

const BR_SENTINEL = "§§BR§§";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "study-note"
  );
}

function inlineMarkdownToHtml(raw: string): string {
  const escaped = escapeHtml(raw.replace(/<\/?[a-zA-Z][^>]*>/g, ""));
  return escaped
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*{1,3}/g, "")
    .replace(/_{2,}/g, "");
}

function isSeparatorRow(line: string): boolean {
  const cleaned = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  if (!cleaned.includes("-")) return false;
  return cleaned.split("|").every((cell) => /^\s*:?-{1,}:?\s*$/.test(cell));
}

function isTableLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return trimmed.startsWith("|") || (trimmed.match(/\|/g)?.length ?? 0) >= 2;
}

/**
 * Converts markdown (including tables, lists, headings, and inline emphasis)
 * to clean, print/Word-safe HTML without literal HTML tag leaks.
 */
export function markdownToExportHtml(markdown: string): string {
  if (!markdown) return "";

  const normalized = markdown
    .replace(/\\n/g, "\n")
    .replace(/\\"/g, '"')
    .replace(/\r\n/g, "\n")
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .split("\n")
    .map((line) =>
      isTableLine(line)
        ? line.replace(/<br\s*\/?>/gi, BR_SENTINEL)
        : line.replace(/<br\s*\/?>/gi, "\n")
    )
    .join("\n")
    .replace(/\\/g, "");

  const lines = normalized.split("\n");
  const out: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      out.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      out.push("</ol>");
      inOl = false;
    }
  };

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (isTableLine(rawLine)) {
      closeLists();
      const tableLines: string[] = [];
      while (i < lines.length && isTableLine(lines[i])) {
        tableLines.push(lines[i]);
        i++;
      }

      const rows = tableLines
        .filter((l) => !isSeparatorRow(l))
        .map((l) =>
          l
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((c) => c.trim())
        )
        .filter((cells) => cells.some((c) => c.length > 0));

      if (rows.length > 0) {
        const colCount = Math.max(...rows.map((r) => r.length));
        const renderCell = (cell: string) =>
          cell
            .split(BR_SENTINEL)
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => inlineMarkdownToHtml(s))
            .join("<br />");

        out.push("<table><thead><tr>");
        for (let c = 0; c < colCount; c++) {
          out.push(`<th>${renderCell(rows[0][c] ?? "")}</th>`);
        }
        out.push("</tr></thead>");
        if (rows.length > 1) {
          out.push("<tbody>");
          for (let r = 1; r < rows.length; r++) {
            out.push("<tr>");
            for (let c = 0; c < colCount; c++) {
              out.push(`<td>${renderCell(rows[r][c] ?? "")}</td>`);
            }
            out.push("</tr>");
          }
          out.push("</tbody>");
        }
        out.push("</table>");
      }
      continue;
    }

    if (!trimmed) {
      closeLists();
      i++;
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      closeLists();
      out.push("<hr />");
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      closeLists();
      const level = Math.min(4, headingMatch[1].length);
      out.push(
        `<h${level}>${inlineMarkdownToHtml(headingMatch[2].replace(/\s*#+\s*$/, ""))}</h${level}>`
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("> ")) {
      closeLists();
      out.push(
        `<blockquote>${inlineMarkdownToHtml(trimmed.slice(2))}</blockquote>`
      );
      i++;
      continue;
    }

    const orderedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (inUl) {
        out.push("</ul>");
        inUl = false;
      }
      if (!inOl) {
        out.push("<ol>");
        inOl = true;
      }
      out.push(`<li>${inlineMarkdownToHtml(orderedMatch[2])}</li>`);
      i++;
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (inOl) {
        out.push("</ol>");
        inOl = false;
      }
      if (!inUl) {
        out.push("<ul>");
        inUl = true;
      }
      out.push(`<li>${inlineMarkdownToHtml(bulletMatch[1])}</li>`);
      i++;
      continue;
    }

    closeLists();
    out.push(
      `<p>${inlineMarkdownToHtml(trimmed.replace(/^#{1,6}\s*/, ""))}</p>`
    );
    i++;
  }

  closeLists();
  return out.join("\n");
}

const SHARED_EXPORT_CSS = `
  @page { margin: 18mm; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    color: #0f172a;
    line-height: 1.65;
    font-size: 13px;
    margin: 0;
    padding: 0;
  }
  .doc-title {
    font-size: 22px;
    font-weight: 800;
    margin: 0 0 6px;
    color: #1e1b4b;
  }
  .doc-meta {
    font-size: 11px;
    color: #64748b;
    margin: 0 0 18px;
    padding-bottom: 10px;
    border-bottom: 2px solid #e2e8f0;
  }
  h1 { font-size: 18px; margin: 18px 0 8px; color: #0f172a; }
  h2 { font-size: 16px; margin: 16px 0 8px; color: #1e293b; }
  h3 { font-size: 14px; margin: 14px 0 6px; color: #1e293b; }
  h4 { font-size: 13px; margin: 12px 0 4px; color: #334155; }
  p { margin: 0 0 10px; }
  ul, ol { margin: 6px 0 12px; padding-left: 22px; }
  li { margin: 4px 0; }
  blockquote {
    border-left: 3px solid #6366f1;
    margin: 10px 0;
    padding: 6px 12px;
    color: #475569;
    background: #f8fafc;
  }
  code {
    background: #f1f5f9;
    padding: 1px 5px;
    border-radius: 4px;
    font-family: Consolas, Monaco, monospace;
    font-size: 12px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 14px 0;
    font-size: 12px;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 8px 10px;
    text-align: left;
    vertical-align: top;
    line-height: 1.5;
  }
  th {
    background: #f1f5f9;
    font-weight: 700;
    color: #0f172a;
  }
  tr { break-inside: avoid; }
  hr {
    border: none;
    border-top: 1px solid #e2e8f0;
    margin: 14px 0;
  }
`;

/**
 * Exports a markdown answer as a clean printable PDF via a hidden iframe (100% offline).
 */
export function exportAsPdf(title: string, markdown: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  const bodyHtml = markdownToExportHtml(markdown);
  const safeTitle = escapeHtml(title || "Study Note");
  const dateLabel = new Date().toLocaleDateString();

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>${SHARED_EXPORT_CSS}</style>
</head>
<body>
  <div class="doc-title">${safeTitle}</div>
  <div class="doc-meta">Saved from Synapse Notebook &middot; ${escapeHtml(dateLabel)}</div>
  ${bodyHtml}
</body>
</html>`);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1000);
    }
  }, 150);
}

/**
 * Exports a markdown answer as a Word-compatible `.doc` file (100% offline).
 */
export function exportAsDoc(title: string, markdown: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  const bodyHtml = markdownToExportHtml(markdown);
  const safeTitle = escapeHtml(title || "Study Note");
  const dateLabel = new Date().toLocaleDateString();

  const wordDocument = `\ufeff<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>${SHARED_EXPORT_CSS}</style>
</head>
<body>
  <div class="doc-title">${safeTitle}</div>
  <div class="doc-meta">Saved from Synapse Notebook &middot; ${escapeHtml(dateLabel)}</div>
  ${bodyHtml}
</body>
</html>`;

  const blob = new Blob([wordDocument], {
    type: "application/msword;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugify(title)}-note.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
