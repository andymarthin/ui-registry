export type MarkdownInline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: MarkdownInline[] }
  | { type: 'em'; children: MarkdownInline[] }
  | { type: 'code'; code: string }
  | { type: 'link'; label: string; href: string };

export type TableAlignment = 'left' | 'center' | 'right' | null;

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; inlines: MarkdownInline[] }
  | { type: 'paragraph'; inlines: MarkdownInline[] }
  | { type: 'list'; ordered: boolean; start: number; items: MarkdownInline[][] }
  | {
      type: 'table';
      headers: MarkdownInline[][];
      alignments: TableAlignment[];
      rows: MarkdownInline[][][];
    }
  | { type: 'code'; lang: string; code: string; fenceLength: number }
  | { type: 'blockquote'; blocks: MarkdownBlock[] }
  | { type: 'hr' };

const HEX_COLOR_TOKEN_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;
const ATX_HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const HR_RE = /^ {0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/;
const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE_RE = /^ {0,3}(`+|~+)[ \t]*$/;
const BLOCKQUOTE_RE = /^ {0,3}> ?(.*)$/;
const UL_ITEM_RE = /^ {0,3}[-*+][ \t]+(.*)$/;
const OL_ITEM_RE = /^ {0,3}(\d{1,9})\.[ \t]+(.*)$/;
const TABLE_DELIMITER_CELL_RE = /^:?-{1,}:?$/;
const ESCAPABLE_PUNCTUATION = new Set(['\\', '`', '*', '_', '{', '}', '[', ']', '(', ')', '#', '+', '-', '.', '!', '|', '<', '>']);

/**
 * Validates and normalizes a Markdown link href against an explicit safe-scheme allowlist.
 * Returns the trimmed href if allowed, or null if unsafe or malformed.
 */
export function sanitizeMarkdownHref(rawHref: string): string | null {
  if (typeof rawHref !== 'string') {
    return null;
  }

  if (CONTROL_CHAR_RE.test(rawHref)) {
    return null;
  }

  const trimmed = rawHref.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }

  if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.startsWith('\\')) {
    return null;
  }

  if (
    trimmed.startsWith('#') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../')
  ) {
    return trimmed;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const schemeEnd = trimmed.indexOf('://') + 3;
    return trimmed.length > schemeEnd ? trimmed : null;
  }

  if (/^mailto:/i.test(trimmed)) {
    return trimmed.length > 7 ? trimmed : null;
  }

  return null;
}

/**
 * Returns true when value is a 3-, 6-, or 8-digit CSS hex color token.
 */
export function isHexColorToken(value: string): boolean {
  return HEX_COLOR_TOKEN_RE.test(value);
}

function pushText(nodes: MarkdownInline[], text: string): void {
  if (!text) {
    return;
  }
  const prev = nodes[nodes.length - 1];
  if (prev && prev.type === 'text') {
    prev.text += text;
  } else {
    nodes.push({ type: 'text', text });
  }
}

function countRun(str: string, index: number, ch: string): number {
  let count = 0;
  while (index + count < str.length && str[index + count] === ch) {
    count += 1;
  }
  return count;
}

function findClosingBackticks(str: string, searchFrom: number, fenceLen: number): number {
  let i = searchFrom;
  while (i < str.length) {
    if (str[i] === '`') {
      const runLen = countRun(str, i, '`');
      if (runLen === fenceLen) {
        return i;
      }
      i += runLen;
      continue;
    }
    i += 1;
  }
  return -1;
}

function normalizeInlineCodeContent(raw: string): string {
  const collapsed = raw.replace(/\r\n?|\n/g, ' ');
  if (
    collapsed.length >= 2 &&
    collapsed.startsWith(' ') &&
    collapsed.endsWith(' ') &&
    /[^ ]/.test(collapsed)
  ) {
    return collapsed.slice(1, -1);
  }
  return collapsed;
}

function findClosingBracket(str: string, openIndex: number): number {
  let depth = 1;
  let i = openIndex + 1;
  while (i < str.length) {
    const ch = str[i];
    if (ch === '\\' && i + 1 < str.length) {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const runLen = countRun(str, i, '`');
      const closeTick = findClosingBackticks(str, i + runLen, runLen);
      i = closeTick !== -1 ? closeTick + runLen : i + runLen;
      continue;
    }
    if (ch === '[') {
      depth += 1;
    } else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
    i += 1;
  }
  return -1;
}

function findClosingParen(str: string, openIndex: number): number {
  let depth = 1;
  let i = openIndex + 1;
  while (i < str.length) {
    const ch = str[i];
    if (ch === '\\' && i + 1 < str.length) {
      i += 2;
      continue;
    }
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
    i += 1;
  }
  return -1;
}

function extractLinkHref(rawInsideParens: string): string {
  const trimmed = rawInsideParens.trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed.startsWith('<')) {
    const closeAngle = trimmed.indexOf('>');
    if (closeAngle > 0) {
      return trimmed.slice(1, closeAngle);
    }
  }
  // Support optional link title after whitespace, e.g. (https://example.com "Title")
  const titleMatch = trimmed.match(/^(\S+)[ \t]+(?:"[^"]*"|'[^']*')$/);
  if (titleMatch) {
    return titleMatch[1];
  }
  return trimmed;
}

function findClosingStrong(str: string, startAfterOpen: number): { innerEnd: number; closeEnd: number } | null {
  let i = startAfterOpen;
  while (i < str.length) {
    const ch = str[i];
    if (ch === '\\' && i + 1 < str.length) {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const runLen = countRun(str, i, '`');
      const closeTick = findClosingBackticks(str, i + runLen, runLen);
      i = closeTick !== -1 ? closeTick + runLen : i + runLen;
      continue;
    }
    if (ch === '*') {
      const runLen = countRun(str, i, '*');
      if (runLen >= 2) {
        // When closing *** (e.g., ***bold italic*** or **bold *italic***),
        // consume the outer trailing ** so the inner * stays paired inside.
        const innerEnd = runLen >= 3 ? i + runLen - 2 : i;
        if (innerEnd > startAfterOpen) {
          return { innerEnd, closeEnd: innerEnd + 2 };
        }
      }
      i += runLen;
      continue;
    }
    i += 1;
  }
  return null;
}

function findClosingEm(str: string, startAfterOpen: number): number {
  let i = startAfterOpen;
  while (i < str.length) {
    const ch = str[i];
    if (ch === '\\' && i + 1 < str.length) {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const runLen = countRun(str, i, '`');
      const closeTick = findClosingBackticks(str, i + runLen, runLen);
      i = closeTick !== -1 ? closeTick + runLen : i + runLen;
      continue;
    }
    if (ch === '*') {
      const runLen = countRun(str, i, '*');
      if (runLen === 1) {
        if (i > startAfterOpen) {
          return i;
        }
      } else if (runLen >= 2) {
        const strongMatch = findClosingStrong(str, i + 2);
        if (strongMatch) {
          i = strongMatch.closeEnd;
          continue;
        }
        if (i > startAfterOpen) {
          return i;
        }
      }
      i += runLen;
      continue;
    }
    i += 1;
  }
  return -1;
}

/**
 * Parses inline Markdown (code spans, links, bold, italic, and escaped characters).
 */
export function parseInlineMarkdown(input: string): MarkdownInline[] {
  if (!input) {
    return [];
  }

  const nodes: MarkdownInline[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    // 1. Backslash escape
    if (ch === '\\' && i + 1 < input.length && ESCAPABLE_PUNCTUATION.has(input[i + 1])) {
      pushText(nodes, input[i + 1]);
      i += 2;
      continue;
    }

    // 2. Inline code span (highest priority, literal contents)
    if (ch === '`') {
      const runLen = countRun(input, i, '`');
      const closeIdx = findClosingBackticks(input, i + runLen, runLen);
      if (closeIdx !== -1) {
        const rawCode = input.slice(i + runLen, closeIdx);
        nodes.push({ type: 'code', code: normalizeInlineCodeContent(rawCode) });
        i = closeIdx + runLen;
        continue;
      }
      pushText(nodes, '`'.repeat(runLen));
      i += runLen;
      continue;
    }

    // 3. Links: [label](href)
    if (ch === '[') {
      const closeBracket = findClosingBracket(input, i);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        const closeParen = findClosingParen(input, closeBracket + 1);
        if (closeParen !== -1) {
          const label = input.slice(i + 1, closeBracket);
          const rawHref = extractLinkHref(input.slice(closeBracket + 2, closeParen));
          const safeHref = sanitizeMarkdownHref(rawHref);
          if (safeHref !== null) {
            nodes.push({ type: 'link', label, href: safeHref });
          } else {
            pushText(nodes, `[${label}]`);
          }
          i = closeParen + 1;
          continue;
        }
      }
      pushText(nodes, '[');
      i += 1;
      continue;
    }

    // 4. Strong (**...**) and Em (*...*)
    if (ch === '*') {
      const runLen = countRun(input, i, '*');
      if (runLen >= 2) {
        const strongMatch = findClosingStrong(input, i + 2);
        if (strongMatch) {
          const inner = input.slice(i + 2, strongMatch.innerEnd);
          nodes.push({
            type: 'strong',
            children: parseInlineMarkdown(inner),
          });
          i = strongMatch.closeEnd;
          continue;
        }
      }

      if (runLen === 1) {
        const closeEm = findClosingEm(input, i + 1);
        if (closeEm !== -1) {
          const inner = input.slice(i + 1, closeEm);
          if (!/^\s+$/.test(inner)) {
            nodes.push({
              type: 'em',
              children: parseInlineMarkdown(inner),
            });
            i = closeEm + 1;
            continue;
          }
        }
      }

      pushText(nodes, '*'.repeat(runLen));
      i += runLen;
      continue;
    }

    // Plain text run up to next special marker
    let next = i + 1;
    while (
      next < input.length &&
      input[next] !== '\\' &&
      input[next] !== '`' &&
      input[next] !== '[' &&
      input[next] !== '*'
    ) {
      next += 1;
    }
    pushText(nodes, input.slice(i, next));
    i = next;
  }

  return nodes;
}

function matchFenceOpen(line: string): { fenceChar: '`' | '~'; fenceLength: number; lang: string } | null {
  const match = line.match(FENCE_OPEN_RE);
  if (!match) {
    return null;
  }
  const fence = match[1];
  const fenceChar = fence[0] as '`' | '~';
  const info = match[2].trim();
  if (fenceChar === '`' && info.includes('`')) {
    return null;
  }
  const lang = info ? info.split(/\s+/)[0] : '';
  return { fenceChar, fenceLength: fence.length, lang };
}

function isFenceClose(line: string, fenceChar: '`' | '~', minLength: number): boolean {
  const match = line.match(FENCE_CLOSE_RE);
  if (!match) {
    return false;
  }
  const fence = match[1];
  return fence[0] === fenceChar && fence.length >= minLength;
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim();
  const rawCells: string[] = [];
  let current = '';
  let inCode = false;
  let codeFenceLen = 0;
  let endsWithUnescapedPipe = false;

  let i = 0;
  while (i < trimmed.length) {
    const ch = trimmed[i];

    if (ch === '`') {
      const runLen = countRun(trimmed, i, '`');
      if (!inCode) {
        const closeTick = findClosingBackticks(trimmed, i + runLen, runLen);
        if (closeTick !== -1) {
          inCode = true;
          codeFenceLen = runLen;
        }
      } else if (runLen === codeFenceLen) {
        inCode = false;
        codeFenceLen = 0;
      }
      current += trimmed.slice(i, i + runLen);
      endsWithUnescapedPipe = false;
      i += runLen;
      continue;
    }

    if (!inCode && ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
      current += '|';
      endsWithUnescapedPipe = false;
      i += 2;
      continue;
    }

    if (!inCode && ch === '|') {
      rawCells.push(current);
      current = '';
      endsWithUnescapedPipe = i === trimmed.length - 1;
      i += 1;
      continue;
    }

    current += ch;
    endsWithUnescapedPipe = false;
    i += 1;
  }

  rawCells.push(current);

  if (trimmed.startsWith('|') && rawCells.length > 0 && rawCells[0].trim() === '') {
    rawCells.shift();
  }
  if (endsWithUnescapedPipe && rawCells.length > 0 && rawCells[rawCells.length - 1].trim() === '') {
    rawCells.pop();
  }

  return rawCells.map((cell) => cell.trim());
}

function parseTableAlignments(line: string, expectedCols: number): TableAlignment[] | null {
  if (!line.includes('|')) {
    return null;
  }
  const cells = splitTableCells(line);
  if (cells.length !== expectedCols || cells.length === 0) {
    return null;
  }
  const alignments: TableAlignment[] = [];
  for (const cell of cells) {
    if (!TABLE_DELIMITER_CELL_RE.test(cell)) {
      return null;
    }
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) {
      alignments.push('center');
    } else if (left) {
      alignments.push('left');
    } else if (right) {
      alignments.push('right');
    } else {
      alignments.push(null);
    }
  }
  return alignments;
}

function isBlockBoundaryLine(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!line.trim()) {
    return true;
  }
  if (matchFenceOpen(line) !== null) {
    return true;
  }
  if (HR_RE.test(line)) {
    return true;
  }
  if (ATX_HEADING_RE.test(line)) {
    return true;
  }
  if (BLOCKQUOTE_RE.test(line)) {
    return true;
  }
  if (UL_ITEM_RE.test(line) || OL_ITEM_RE.test(line)) {
    return true;
  }
  if (
    index + 1 < lines.length &&
    line.includes('|') &&
    parseTableAlignments(lines[index + 1], splitTableCells(line).length) !== null
  ) {
    return true;
  }
  return false;
}

/**
 * Parses a Markdown document into structured block and inline AST nodes.
 */
export function parseMarkdown(markdown: string): MarkdownBlock[] {
  if (!markdown) {
    return [];
  }

  const normalized = markdown.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 1. Fenced code block (3+ backticks or tildes, including 4-backtick fences)
    const fenceOpen = matchFenceOpen(line);
    if (fenceOpen) {
      const codeLines: string[] = [];
      let j = i + 1;
      while (j < lines.length) {
        if (isFenceClose(lines[j], fenceOpen.fenceChar, fenceOpen.fenceLength)) {
          j += 1;
          break;
        }
        codeLines.push(lines[j]);
        j += 1;
      }
      blocks.push({
        type: 'code',
        lang: fenceOpen.lang,
        code: codeLines.join('\n'),
        fenceLength: fenceOpen.fenceLength,
      });
      i = j;
      continue;
    }

    // 2. Horizontal rule (checked before unordered list so `* * *` / `- - -` is hr)
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // 3. ATX Heading (# through ######)
    const headingMatch = line.match(ATX_HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const rawContent = (headingMatch[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '').trim();
      blocks.push({
        type: 'heading',
        level,
        inlines: parseInlineMarkdown(rawContent),
      });
      i += 1;
      continue;
    }

    // 4. Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      let j = i;
      while (j < lines.length) {
        const quoteMatch = lines[j].match(BLOCKQUOTE_RE);
        if (!quoteMatch) {
          break;
        }
        quoteLines.push(quoteMatch[1]);
        j += 1;
      }
      blocks.push({
        type: 'blockquote',
        blocks: parseMarkdown(quoteLines.join('\n')),
      });
      i = j;
      continue;
    }

    // 5. GFM Pipe Table
    if (i + 1 < lines.length && line.includes('|')) {
      const headerCells = splitTableCells(line);
      const alignments = parseTableAlignments(lines[i + 1], headerCells.length);
      if (alignments) {
        const rows: MarkdownInline[][][] = [];
        let j = i + 2;
        while (j < lines.length) {
          const rowLine = lines[j];
          if (
            !rowLine.trim() ||
            !rowLine.includes('|') ||
            matchFenceOpen(rowLine) !== null ||
            HR_RE.test(rowLine) ||
            ATX_HEADING_RE.test(rowLine) ||
            BLOCKQUOTE_RE.test(rowLine)
          ) {
            break;
          }
          const rawRowCells = splitTableCells(rowLine);
          const parsedRow: MarkdownInline[][] = [];
          for (let col = 0; col < headerCells.length; col += 1) {
            parsedRow.push(col < rawRowCells.length ? parseInlineMarkdown(rawRowCells[col]) : []);
          }
          rows.push(parsedRow);
          j += 1;
        }

        blocks.push({
          type: 'table',
          headers: headerCells.map((cell) => parseInlineMarkdown(cell)),
          alignments,
          rows,
        });
        i = j;
        continue;
      }
    }

    // 6. Ordered or Unordered List
    const ulMatch = line.match(UL_ITEM_RE);
    const olMatch = ulMatch ? null : line.match(OL_ITEM_RE);
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const start = olMatch ? Number(olMatch[1]) : 1;
      const rawItems: string[] = [olMatch ? olMatch[2] : (ulMatch ? ulMatch[1] : '')];
      let j = i + 1;

      while (j < lines.length) {
        const nextLine = lines[j];

        // Single blank line inside a loose list of the same orderedness
        if (!nextLine.trim()) {
          if (j + 1 < lines.length) {
            const afterBlank = lines[j + 1];
            const nextSameList = ordered
              ? OL_ITEM_RE.test(afterBlank)
              : !HR_RE.test(afterBlank) && UL_ITEM_RE.test(afterBlank);
            if (nextSameList) {
              j += 1;
              continue;
            }
          }
          break;
        }

        if (HR_RE.test(nextLine)) {
          break;
        }

        const nextUl = nextLine.match(UL_ITEM_RE);
        const nextOl = nextUl ? null : nextLine.match(OL_ITEM_RE);
        if (ordered && nextOl) {
          rawItems.push(nextOl[2]);
          j += 1;
          continue;
        }
        if (!ordered && nextUl) {
          rawItems.push(nextUl[1]);
          j += 1;
          continue;
        }

        // Different list type or other block boundary ends this list
        if (nextUl || nextOl || isBlockBoundaryLine(lines, j)) {
          break;
        }

        // Indented or lazy continuation of the current list item
        if (/^ {2,}\S/.test(nextLine) || !isBlockBoundaryLine(lines, j)) {
          rawItems[rawItems.length - 1] = `${rawItems[rawItems.length - 1]} ${nextLine.trim()}`;
          j += 1;
          continue;
        }

        break;
      }

      blocks.push({
        type: 'list',
        ordered,
        start,
        items: rawItems.map((item) => parseInlineMarkdown(item.trim())),
      });
      i = j;
      continue;
    }

    // 7. Paragraph
    const paraLines: string[] = [line.trim()];
    let j = i + 1;
    while (j < lines.length && !isBlockBoundaryLine(lines, j)) {
      paraLines.push(lines[j].trim());
      j += 1;
    }
    blocks.push({
      type: 'paragraph',
      inlines: parseInlineMarkdown(paraLines.join(' ')),
    });
    i = j;
  }

  return blocks;
}
