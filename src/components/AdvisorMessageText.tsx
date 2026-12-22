import type { ReactNode } from 'react';

interface AdvisorMessageTextProps {
  text: string;
  onOpenPdfPage?: (pdfPage: number) => void;
}

/**
 * Safely renders advisor prose (paragraphs, headings, bullets, **bold** emphasis,
 * and clickable inline [Section, Printed Page X, PDF Page Y] citations) using
 * pure React JSX with zero HTML injection.
 */
function renderInline(line: string, onOpenPdfPage?: (pdfPage: number) => void): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Match **bold** segments or inline citation brackets containing a page reference.
  const tokenPattern = /(\*\*[^*]+\*\*|\[[^[\]]*(?:Printed Page|PDF Page|Page)\s+\d+[^[\]]*\])/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenPattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${key++}`} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('[') && token.endsWith(']')) {
      const inner = token.slice(1, -1);
      const pdfMatch = inner.match(/PDF\s+(?:Page|p\.?)\s*(\d+)/i);
      const pdfPage = pdfMatch ? Number(pdfMatch[1]) : null;

      if (pdfPage && onOpenPdfPage) {
        nodes.push(
          <button
            key={`c-${key++}`}
            type="button"
            onClick={() => onOpenPdfPage(pdfPage)}
            title={`Jump to PDF page ${pdfPage}`}
            className="inline text-[12px] font-medium text-[#9B1C2E] hover:underline align-baseline mx-0.5"
          >
            [{inner}]
          </button>
        );
      } else {
        nodes.push(
          <span key={`c-${key++}`} className="text-[12px] text-slate-500 mx-0.5">
            [{inner}]
          </span>
        );
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

export function AdvisorMessageText({ text, onOpenPdfPage }: AdvisorMessageTextProps) {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-3 text-sm text-slate-800 leading-relaxed">
      {blocks.map((block, idx) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const isBulletBlock = lines.length > 0 && lines.every((l) => /^[-*•]\s+/.test(l));
        const isHeadingLine =
          lines.length === 1 &&
          (/^#{1,3}\s+/.test(lines[0]) || (/^\*\*[^*]+\*\*:?$/.test(lines[0]) && lines[0].length < 80));

        if (isHeadingLine) {
          const cleanHeading = lines[0].replace(/^#{1,3}\s+/, '').replace(/^\*\*|\*\*:?$/g, '').trim();
          return (
            <h4 key={idx} className="text-sm font-semibold text-slate-900 pt-1">
              {cleanHeading}
            </h4>
          );
        }

        if (isBulletBlock) {
          return (
            <ul key={idx} className="list-disc pl-5 space-y-1.5 text-slate-700">
              {lines.map((line, li) => (
                <li key={li} className="leading-relaxed">
                  {renderInline(line.replace(/^[-*•]\s+/, ''), onOpenPdfPage)}
                </li>
              ))}
            </ul>
          );
        }

        // Mixed block: render prose lines and adjacent bullets cleanly.
        const elements: ReactNode[] = [];
        let bulletBuffer: string[] = [];
        const flushBullets = (suffix: string) => {
          if (bulletBuffer.length === 0) return;
          elements.push(
            <ul key={`${idx}-ul-${suffix}`} className="list-disc pl-5 space-y-1.5 text-slate-700 mt-1.5">
              {bulletBuffer.map((bl, bi) => (
                <li key={bi} className="leading-relaxed">
                  {renderInline(bl, onOpenPdfPage)}
                </li>
              ))}
            </ul>
          );
          bulletBuffer = [];
        };

        lines.forEach((line, li) => {
          if (/^[-*•]\s+/.test(line)) {
            bulletBuffer.push(line.replace(/^[-*•]\s+/, ''));
          } else {
            flushBullets(`p-${li}`);
            elements.push(
              <p key={`${idx}-p-${li}`} className="leading-relaxed">
                {renderInline(line, onOpenPdfPage)}
              </p>
            );
          }
        });
        flushBullets('end');

        return (
          <div key={idx} className="space-y-2">
            {elements}
          </div>
        );
      })}
    </div>
  );
}
