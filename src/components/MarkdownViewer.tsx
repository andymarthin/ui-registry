import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Code2, Copy, Eye } from 'lucide-react';
import {
  isHexColorToken,
  parseMarkdown,
  type MarkdownBlock,
  type MarkdownInline,
  type TableAlignment,
} from '../utils/markdown-parser';

export type MarkdownViewMode = 'preview' | 'raw';

export interface MarkdownViewerProps {
  markdown: string;
  title: string;
  metaLabel?: string;
  mode: MarkdownViewMode;
  onModeChange: (mode: MarkdownViewMode) => void;
  maxHeightClass?: string;
  showColorSwatches?: boolean;
}

const SAFE_EXTERNAL_URL_RE = /^https?:\/\//i;
const SAFE_RELATIVE_OR_MAILTO_RE = /^(#|\/|\.\/|\.\.\/|mailto:)/i;

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea fallback
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}

function getAlignmentClass(alignment: TableAlignment | undefined): string {
  switch (alignment) {
    case 'center':
      return 'text-center';
    case 'right':
      return 'text-right';
    case 'left':
    default:
      return 'text-left';
  }
}

function renderInlines(
  inlines: readonly MarkdownInline[],
  showColorSwatches: boolean,
) {
  return inlines.map((node, index) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={index}>{node.text}</Fragment>;
      case 'strong':
        return (
          <strong key={index} className="font-semibold text-zinc-100">
            {renderInlines(node.children, showColorSwatches)}
          </strong>
        );
      case 'em':
        return (
          <em key={index} className="italic text-zinc-200">
            {renderInlines(node.children, showColorSwatches)}
          </em>
        );
      case 'code': {
        const showSwatch = showColorSwatches && isHexColorToken(node.code);
        return (
          <code
            key={index}
            className="rounded border border-zinc-800 bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[11px] text-sky-300"
          >
            {showSwatch && (
              <span
                aria-hidden="true"
                className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] border border-white/20 align-middle"
                style={{ backgroundColor: node.code }}
              />
            )}
            {node.code}
          </code>
        );
      }
      case 'link': {
        const linkClass =
          'text-sky-400 underline decoration-sky-500/40 underline-offset-2 transition hover:text-sky-300 hover:decoration-sky-400';
        if (SAFE_EXTERNAL_URL_RE.test(node.href)) {
          return (
            <a
              key={index}
              href={node.href}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              {node.label}
            </a>
          );
        }
        if (SAFE_RELATIVE_OR_MAILTO_RE.test(node.href)) {
          return (
            <a key={index} href={node.href} className={linkClass}>
              {node.label}
            </a>
          );
        }
        return (
          <span key={index} className="text-zinc-300">
            {node.label}
          </span>
        );
      }
    }
  });
}

function CodeBlockCard({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const lineCount = code.length === 0 ? 0 : code.split('\n').length;

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(code);
    if (!ok) {
      return;
    }
    setCopied(true);
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1800);
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-zinc-800 bg-[#0A0A0B]">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/50 px-3.5 py-1.5">
        <div className="flex items-center gap-2">
          <span className="rounded bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] font-medium text-zinc-300">
            {lang || 'text'}
          </span>
          <span className="font-mono text-[11px] text-zinc-500">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-zinc-300">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderHeading(
  level: 1 | 2 | 3 | 4 | 5 | 6,
  inlines: readonly MarkdownInline[],
  showColorSwatches: boolean,
  key: number,
) {
  const content = renderInlines(inlines, showColorSwatches);
  switch (level) {
    case 1:
      return (
        <h1
          key={key}
          className="mt-1 mb-4 border-b border-zinc-800 pb-2.5 text-xl font-semibold tracking-tight text-zinc-100 first:mt-0"
        >
          {content}
        </h1>
      );
    case 2:
      return (
        <h2
          key={key}
          className="mt-6 mb-3 border-b border-zinc-800/60 pb-1.5 text-base font-semibold tracking-tight text-zinc-100 first:mt-0"
        >
          {content}
        </h2>
      );
    case 3:
      return (
        <h3
          key={key}
          className="mt-5 mb-2 text-sm font-semibold tracking-tight text-zinc-100 first:mt-0"
        >
          {content}
        </h3>
      );
    case 4:
      return (
        <h4
          key={key}
          className="mt-4 mb-1.5 text-sm font-medium text-zinc-200 first:mt-0"
        >
          {content}
        </h4>
      );
    case 5:
      return (
        <h5
          key={key}
          className="mt-3 mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-300 first:mt-0"
        >
          {content}
        </h5>
      );
    case 6:
      return (
        <h6
          key={key}
          className="mt-3 mb-1 text-xs font-medium uppercase tracking-wider text-zinc-400 first:mt-0"
        >
          {content}
        </h6>
      );
  }
}

function renderBlocks(
  blocks: readonly MarkdownBlock[],
  showColorSwatches: boolean,
) {
  return blocks.map((block, index) => {
    switch (block.type) {
      case 'heading':
        return renderHeading(
          block.level,
          block.inlines,
          showColorSwatches,
          index,
        );
      case 'paragraph':
        return (
          <p
            key={index}
            className="my-2.5 text-sm leading-relaxed text-zinc-300 first:mt-0 last:mb-0"
          >
            {renderInlines(block.inlines, showColorSwatches)}
          </p>
        );
      case 'list': {
        const items = block.items.map((item, itemIdx) => (
          <li key={itemIdx} className="pl-1">
            {renderInlines(item, showColorSwatches)}
          </li>
        ));
        if (block.ordered) {
          return (
            <ol
              key={index}
              start={block.start}
              className="my-3 list-decimal space-y-1.5 pl-6 text-sm leading-relaxed text-zinc-300 marker:font-mono marker:text-xs marker:text-zinc-500"
            >
              {items}
            </ol>
          );
        }
        return (
          <ul
            key={index}
            className="my-3 list-disc space-y-1.5 pl-6 text-sm leading-relaxed text-zinc-300 marker:text-zinc-500"
          >
            {items}
          </ul>
        );
      }
      case 'table':
        return (
          <div
            key={index}
            className="my-4 overflow-x-auto rounded-lg border border-zinc-800 bg-[#0A0A0B]"
          >
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-zinc-900/70 text-zinc-200">
                <tr>
                  {block.headers.map((headerCell, colIdx) => (
                    <th
                      key={colIdx}
                      className={`border-b border-zinc-800 px-3.5 py-2.5 font-semibold tracking-tight text-zinc-200 ${getAlignmentClass(block.alignments[colIdx])}`}
                    >
                      {renderInlines(headerCell, showColorSwatches)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {block.rows.map((row, rowIdx) => {
                  const colCount = Math.max(block.headers.length, row.length);
                  return (
                    <tr
                      key={rowIdx}
                      className="transition-colors hover:bg-zinc-900/40"
                    >
                      {Array.from({ length: colCount }, (_, colIdx) => (
                        <td
                          key={colIdx}
                          className={`px-3.5 py-2.5 align-top text-zinc-300 ${getAlignmentClass(block.alignments[colIdx])}`}
                        >
                          {renderInlines(row[colIdx] ?? [], showColorSwatches)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      case 'code':
        return <CodeBlockCard key={index} lang={block.lang} code={block.code} />;
      case 'blockquote':
        return (
          <blockquote
            key={index}
            className="my-3 rounded-r-md border-l-2 border-sky-500/40 bg-zinc-900/40 py-1 pl-4 pr-3 text-zinc-300"
          >
            {renderBlocks(block.blocks, showColorSwatches)}
          </blockquote>
        );
      case 'hr':
        return <hr key={index} className="my-5 border-0 border-t border-zinc-800" />;
    }
  });
}

export default function MarkdownViewer({
  markdown,
  title,
  metaLabel,
  mode,
  onModeChange,
  maxHeightClass = 'max-h-[65vh]',
  showColorSwatches = true,
}: MarkdownViewerProps) {
  const blocks = useMemo(() => parseMarkdown(markdown), [markdown]);

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-xs text-zinc-400">{title}</span>
          {metaLabel && (
            <span className="font-mono text-[11px] text-zinc-500">
              {metaLabel}
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label="Markdown view mode"
          className="inline-flex rounded-lg border border-zinc-800 bg-[#0A0A0B] p-0.5"
        >
          <button
            type="button"
            aria-pressed={mode === 'preview'}
            onClick={() => onModeChange('preview')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              mode === 'preview'
                ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>
          <button
            type="button"
            aria-pressed={mode === 'raw'}
            onClick={() => onModeChange('raw')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              mode === 'raw'
                ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Raw
          </button>
        </div>
      </div>

      {mode === 'raw' ? (
        <pre
          className={`${maxHeightClass} overflow-auto p-4 font-mono text-xs leading-relaxed text-zinc-300`}
          data-markdown-view="raw"
        >
          <code>{markdown}</code>
        </pre>
      ) : (
        <div
          className={`${maxHeightClass} overflow-y-auto px-5 py-5 sm:px-6`}
          data-markdown-view="preview"
        >
          {renderBlocks(blocks, showColorSwatches)}
        </div>
      )}
    </div>
  );
}
