"use client";

/**
 * Extract plain text from a `.docx` file completely client-side using Mammoth.
 */
export async function extractDocxText(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const mammoth = await import("mammoth");
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value.trim();
}

/**
 * Extract plain text from a `.pdf` file using the browser-loaded PDF.js library.
 */
export async function extractPdfText(
  file: File,
  onProgress?: (page: number, total: number) => void
): Promise<string> {
  const pdfjsLib = (window as unknown as { pdfjsLib?: any }).pdfjsLib;
  if (!pdfjsLib) {
    throw new Error(
      "PDF parser library is still loading. Please try again in a few seconds."
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) })
    .promise;

  let extractedText = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(i, pdf.numPages);
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map((item: any) => item.str).join(" ");
    extractedText += pageText + "\n";
  }

  return extractedText.trim();
}

export function getFileExtension(fileName: string): string {
  return fileName.split(".").pop()?.toLowerCase() || "";
}

export function isPdfFile(file: File): boolean {
  return (
    file.type === "application/pdf" || getFileExtension(file.name) === "pdf"
  );
}

export function isDocxFile(file: File): boolean {
  return (
    file.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    getFileExtension(file.name) === "docx"
  );
}
