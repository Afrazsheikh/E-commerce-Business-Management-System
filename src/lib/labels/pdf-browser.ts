'use client';

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
}

function groupItemsIntoText(items: PositionedTextItem[]): string {
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;

  for (const item of items) {
    if (lastY !== null && Math.abs(item.y - lastY) > 3) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = item.str;
    } else {
      currentLine += (currentLine && item.str ? ' ' : '') + item.str;
    }
    lastY = item.y;
  }
  if (currentLine.trim()) lines.push(currentLine.trim());
  return lines.join('\n');
}

function sortTopToBottomLeftToRight(items: PositionedTextItem[]): PositionedTextItem[] {
  return [...items].sort((a, b) => {
    if (Math.abs(b.y - a.y) > 3) return b.y - a.y;
    return a.x - b.x;
  });
}

/**
 * Extracts plain text per page (and splits 2-column multi-label sheets cleanly)
 * directly in the browser. The PDF binary is never uploaded or stored in MongoDB.
 */
export async function extractPdfPagesInBrowser(
  file: File,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<string[]> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const pages: string[] = [];
  const totalPages = pdf.numPages;

  try {
    for (let p = 1; p <= totalPages; p++) {
      onProgress?.(p, totalPages);

      const page = await pdf.getPage(p);
      const content = await page.getTextContent();

      const rawItems: PositionedTextItem[] = [];
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const textItem = item as { str: string; transform?: number[] };
        if (!textItem.str) continue;
        const x = textItem.transform ? textItem.transform[4] : 0;
        const y = textItem.transform ? Math.round(textItem.transform[5]) : 0;
        rawItems.push({ str: textItem.str, x, y });
      }

      // Detect 2-column / 4-in-1 label sheets (two shipping headers side-by-side at same Y)
      const headerItems = rawItems.filter((it) =>
        /^(customer\s*address|ship\s*to|deliver\s*to)\b/i.test(it.str.trim())
      );

      let splitX: number | null = null;
      for (let i = 0; i < headerItems.length && splitX === null; i++) {
        for (let j = i + 1; j < headerItems.length; j++) {
          const dy = Math.abs(headerItems[i].y - headerItems[j].y);
          const dx = Math.abs(headerItems[i].x - headerItems[j].x);
          if (dy <= 40 && dx >= 150) {
            const rightX = Math.max(headerItems[i].x, headerItems[j].x);
            splitX = rightX - 12;
            break;
          }
        }
      }

      if (splitX !== null) {
        const leftCol = sortTopToBottomLeftToRight(rawItems.filter((it) => it.x < splitX!));
        const rightCol = sortTopToBottomLeftToRight(rawItems.filter((it) => it.x >= splitX!));
        const leftText = groupItemsIntoText(leftCol);
        const rightText = groupItemsIntoText(rightCol);
        const combined = [leftText, rightText].filter(Boolean).join('\n');
        pages.push(combined);
      } else {
        pages.push(groupItemsIntoText(rawItems));
      }

      if (p % 10 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
  } finally {
    await loadingTask.destroy();
  }

  return pages;
}
