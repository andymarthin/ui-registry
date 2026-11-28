import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createDefaultCustomization } from '../src/templates/customize.ts';
import { generateDesignGuideMarkdown } from '../src/templates/design-guide.ts';
import { applyThemeScheme } from '../src/templates/design-schema.ts';
import { meta as glassPortfolioMeta } from '../src/templates/glass-portfolio/meta.ts';
import { generateTemplateMarkdown } from '../src/templates/markdown.ts';
import {
  isHexColorToken,
  parseInlineMarkdown,
  parseMarkdown,
  sanitizeMarkdownHref,
} from '../src/utils/markdown-parser.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function inlineToPlainText(inlines) {
  return inlines
    .map((node) => {
      switch (node.type) {
        case 'text':
          return node.text;
        case 'code':
          return node.code;
        case 'link':
          return node.label;
        case 'strong':
        case 'em':
          return inlineToPlainText(node.children);
      }
    })
    .join('');
}

describe('sanitizeMarkdownHref', () => {
  it('allows safe http, https, mailto, relative paths, and hash anchors', () => {
    assert.equal(sanitizeMarkdownHref('https://example.com/docs'), 'https://example.com/docs');
    assert.equal(sanitizeMarkdownHref('http://localhost:4321/r/glass.md'), 'http://localhost:4321/r/glass.md');
    assert.equal(sanitizeMarkdownHref('mailto:soren@vancelab.io'), 'mailto:soren@vancelab.io');
    assert.equal(sanitizeMarkdownHref('#design-identity'), '#design-identity');
    assert.equal(sanitizeMarkdownHref('/r/glass-portfolio.design.md'), '/r/glass-portfolio.design.md');
    assert.equal(sanitizeMarkdownHref('./components/Nav.tsx'), './components/Nav.tsx');
    assert.equal(sanitizeMarkdownHref('../DESIGN.md'), '../DESIGN.md');
    assert.equal(sanitizeMarkdownHref('  https://example.com  '), 'https://example.com');
  });

  it('blocks javascript, data, vbscript, protocol-relative //, and control-char/whitespace tricks', () => {
    assert.equal(sanitizeMarkdownHref('javascript:alert(1)'), null);
    assert.equal(sanitizeMarkdownHref('JaVaScRiPt:alert(1)'), null);
    assert.equal(sanitizeMarkdownHref('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeMarkdownHref('vbscript:msgbox(1)'), null);
    assert.equal(sanitizeMarkdownHref('//evil.com/phish'), null);
    assert.equal(sanitizeMarkdownHref('/\\evil.com'), null);
    assert.equal(sanitizeMarkdownHref('java\tscript:alert(1)'), null);
    assert.equal(sanitizeMarkdownHref('java\nscript:alert(1)'), null);
    assert.equal(sanitizeMarkdownHref('\u0000https://example.com'), null);
    assert.equal(sanitizeMarkdownHref('https://example.com/with space'), null);
    assert.equal(sanitizeMarkdownHref(''), null);
    assert.equal(sanitizeMarkdownHref('   '), null);
  });
});

describe('isHexColorToken', () => {
  it('matches 3-, 6-, and 8-digit hex color tokens', () => {
    assert.equal(isHexColorToken('#FFF'), true);
    assert.equal(isHexColorToken('#09a'), true);
    assert.equal(isHexColorToken('#38BDF8'), true);
    assert.equal(isHexColorToken('#0A0A0BFF'), true);
  });

  it('rejects non-hex strings and invalid lengths', () => {
    assert.equal(isHexColorToken('38BDF8'), false);
    assert.equal(isHexColorToken('#FF'), false);
    assert.equal(isHexColorToken('#12345'), false);
    assert.equal(isHexColorToken('#1234567'), false);
    assert.equal(isHexColorToken('#GGGGGG'), false);
    assert.equal(isHexColorToken('rgba(255, 255, 255, 0.04)'), false);
    assert.equal(isHexColorToken(' #FFF'), false);
  });
});

describe('parseInlineMarkdown', () => {
  it('parses bold, italic, nested emphasis, inline code, and links', () => {
    const nodes = parseInlineMarkdown(
      'Use **`#38BDF8`** with *italic* and **bold *nested*** plus [Guide](https://example.com/guide).',
    );

    assert.deepEqual(nodes, [
      { type: 'text', text: 'Use ' },
      { type: 'strong', children: [{ type: 'code', code: '#38BDF8' }] },
      { type: 'text', text: ' with ' },
      { type: 'em', children: [{ type: 'text', text: 'italic' }] },
      { type: 'text', text: ' and ' },
      {
        type: 'strong',
        children: [
          { type: 'text', text: 'bold ' },
          { type: 'em', children: [{ type: 'text', text: 'nested' }] },
        ],
      },
      { type: 'text', text: ' plus ' },
      { type: 'link', label: 'Guide', href: 'https://example.com/guide' },
      { type: 'text', text: '.' },
    ]);
  });

  it('treats inline code spans as literal and supports multi-backtick code spans', () => {
    const nodes = parseInlineMarkdown('Keep `**not bold**` and ``use `ticks` literally`` intact.');
    assert.deepEqual(nodes, [
      { type: 'text', text: 'Keep ' },
      { type: 'code', code: '**not bold**' },
      { type: 'text', text: ' and ' },
      { type: 'code', code: 'use `ticks` literally' },
      { type: 'text', text: ' intact.' },
    ]);
  });

  it('emits plain text [label] when a link fails href sanitization', () => {
    const nodes = parseInlineMarkdown(
      'Click [Danger](javascript:alert(1)) or [Safe](#section) or [Proto](//evil.test).',
    );
    assert.deepEqual(nodes, [
      { type: 'text', text: 'Click [Danger] or ' },
      { type: 'link', label: 'Safe', href: '#section' },
      { type: 'text', text: ' or [Proto].' },
    ]);
  });
});

describe('parseMarkdown blocks', () => {
  it('parses headings h1-h6, paragraphs, and normalizes CRLF/CR line endings', () => {
    const md = '# H1\r\n## H2\r### H3 ###\n#### H4\n##### H5\n###### H6\n\nFirst line\nsecond line.';
    const blocks = parseMarkdown(md);

    assert.equal(blocks.length, 7);
    for (let level = 1; level <= 6; level += 1) {
      const heading = blocks[level - 1];
      assert.equal(heading.type, 'heading');
      assert.equal(heading.level, level);
      assert.equal(inlineToPlainText(heading.inlines), `H${level}`);
    }
    assert.deepEqual(blocks[6], {
      type: 'paragraph',
      inlines: [{ type: 'text', text: 'First line second line.' }],
    });
  });

  it('parses unordered and ordered lists including non-1 start numbers', () => {
    const md = [
      '- Alpha',
      '* Bravo',
      '+ Charlie',
      '',
      '4. Fourth step',
      '5. Fifth step',
    ].join('\n');

    const blocks = parseMarkdown(md);
    assert.equal(blocks.length, 2);
    assert.deepEqual(blocks[0], {
      type: 'list',
      ordered: false,
      start: 1,
      items: [
        [{ type: 'text', text: 'Alpha' }],
        [{ type: 'text', text: 'Bravo' }],
        [{ type: 'text', text: 'Charlie' }],
      ],
    });
    assert.deepEqual(blocks[1], {
      type: 'list',
      ordered: true,
      start: 4,
      items: [
        [{ type: 'text', text: 'Fourth step' }],
        [{ type: 'text', text: 'Fifth step' }],
      ],
    });
  });

  it('parses GFM tables with alignments, hex tokens, escaped pipes, and pipes inside inline code', () => {
    const md = [
      '| Token | Value | Alignment | Notes |',
      '| :--- | :---: | ---: | --- |',
      '| `accent` | `#38BDF8` | `a | b` | escaped \\| pipe |',
    ].join('\n');

    const blocks = parseMarkdown(md);
    assert.equal(blocks.length, 1);
    const table = blocks[0];
    assert.equal(table.type, 'table');
    assert.deepEqual(table.alignments, ['left', 'center', 'right', null]);
    assert.equal(table.headers.length, 4);
    assert.deepEqual(
      table.headers.map(inlineToPlainText),
      ['Token', 'Value', 'Alignment', 'Notes'],
    );
    assert.equal(table.rows.length, 1);
    assert.deepEqual(table.rows[0][0], [{ type: 'code', code: 'accent' }]);
    assert.deepEqual(table.rows[0][1], [{ type: 'code', code: '#38BDF8' }]);
    assert.equal(isHexColorToken(table.rows[0][1][0].code), true);
    assert.deepEqual(table.rows[0][2], [{ type: 'code', code: 'a | b' }]);
    assert.deepEqual(table.rows[0][3], [{ type: 'text', text: 'escaped | pipe' }]);
  });

  it('parses 3-backtick and tilde fences, plus 4-backtick markdown fence containing inner triple-backtick blocks', () => {
    const md = [
      '```tsx',
      'export const Box = () => <div />;',
      '```',
      '',
      '~~~~ts',
      'const mode = "tilde";',
      '~~~~',
      '',
      '````markdown',
      '# Embedded Guide',
      '',
      '```tsx',
      'export function InnerSnippet() {',
      '  return null;',
      '}',
      '```',
      '',
      'Trailing text inside outer fence.',
      '````',
      '',
      'After outer fence.',
    ].join('\n');

    const blocks = parseMarkdown(md);
    assert.equal(blocks.length, 4);

    assert.deepEqual(blocks[0], {
      type: 'code',
      lang: 'tsx',
      code: 'export const Box = () => <div />;',
      fenceLength: 3,
    });

    assert.deepEqual(blocks[1], {
      type: 'code',
      lang: 'ts',
      code: 'const mode = "tilde";',
      fenceLength: 4,
    });

    assert.equal(blocks[2].type, 'code');
    assert.equal(blocks[2].lang, 'markdown');
    assert.equal(blocks[2].fenceLength, 4);
    assert.match(blocks[2].code, /```tsx\nexport function InnerSnippet\(\)/);
    assert.match(blocks[2].code, /Trailing text inside outer fence\./);

    assert.deepEqual(blocks[3], {
      type: 'paragraph',
      inlines: [{ type: 'text', text: 'After outer fence.' }],
    });
  });

  it('handles unclosed fenced code blocks at EOF gracefully', () => {
    const blocks = parseMarkdown('```ts\nconst x = 1;');
    assert.deepEqual(blocks, [
      {
        type: 'code',
        lang: 'ts',
        code: 'const x = 1;',
        fenceLength: 3,
      },
    ]);
  });

  it('parses blockquotes recursively and horizontal rules', () => {
    const md = [
      '> ## Quoted Title',
      '>',
      '> Quoted **body** text.',
      '',
      '---',
      '',
      '***',
      '',
      '___',
    ].join('\n');

    const blocks = parseMarkdown(md);
    assert.equal(blocks.length, 4);
    assert.equal(blocks[0].type, 'blockquote');
    assert.equal(blocks[0].blocks.length, 2);
    assert.equal(blocks[0].blocks[0].type, 'heading');
    assert.equal(blocks[0].blocks[0].level, 2);
    assert.equal(blocks[0].blocks[1].type, 'paragraph');
    assert.deepEqual(blocks[1], { type: 'hr' });
    assert.deepEqual(blocks[2], { type: 'hr' });
    assert.deepEqual(blocks[3], { type: 'hr' });
  });
});

describe('integration with real template generators', () => {
  it('parses generateDesignGuideMarkdown output with palette table and all expected sections', () => {
    const base = createDefaultCustomization(glassPortfolioMeta);
    const customized = applyThemeScheme(base, 'midnight-glass');
    customized.copy.brandName = 'Astra Optics';

    const designGuideMd = generateDesignGuideMarkdown(glassPortfolioMeta, customized);
    const blocks = parseMarkdown(designGuideMd);

    const headings = blocks
      .filter((block) => block.type === 'heading')
      .map((block) => ({ level: block.level, text: inlineToPlainText(block.inlines) }));

    assert.deepEqual(headings[0], {
      level: 1,
      text: `DESIGN.md — ${glassPortfolioMeta.name}`,
    });

    const h2Titles = headings.filter((h) => h.level === 2).map((h) => h.text);
    assert.deepEqual(h2Titles, [
      'Design Identity',
      'Color Palette & Tokens',
      'Typography',
      'Layout, Geometry & Spacing',
      'Surfaces, Elevation & Motion',
      'Component & Layout Patterns',
      'Design Rules',
      'Extending This UI',
    ]);

    const paletteTable = blocks.find((block) => block.type === 'table');
    assert.ok(paletteTable);
    assert.deepEqual(
      paletteTable.headers.map(inlineToPlainText),
      ['Token', 'Value', 'Usage'],
    );
    assert.ok(paletteTable.rows.length >= 8);

    const accentRow = paletteTable.rows.find((row) => inlineToPlainText(row[0]) === 'accent');
    assert.ok(accentRow);
    assert.equal(inlineToPlainText(accentRow[1]), '#38BDF8');
    assert.equal(isHexColorToken(inlineToPlainText(accentRow[1])), true);
  });

  it('parses generateTemplateMarkdown output including custom overrides, ts/tsx files, and 4-backtick DESIGN.md', () => {
    const base = createDefaultCustomization(glassPortfolioMeta);
    const customized = applyThemeScheme(base, 'midnight-glass');
    customized.copy.brandName = 'Astra Optics';

    const navPath = path.join(repoRoot, 'src/templates/glass-portfolio/FloatingGlassNav.tsx');
    const navContent = readFileSync(navPath, 'utf8');
    const sampleFiles = [
      {
        filename: 'types.ts',
        targetPath: 'src/components/glass-portfolio/types.ts',
        content: 'export interface PortfolioMetric {\n  label: string;\n  value: string;\n}\n',
      },
      {
        filename: 'FloatingGlassNav.tsx',
        targetPath: 'src/components/glass-portfolio/FloatingGlassNav.tsx',
        content: navContent,
      },
    ];

    const templateMd = generateTemplateMarkdown(glassPortfolioMeta, sampleFiles, customized);
    const blocks = parseMarkdown(templateMd);

    const headings = blocks
      .filter((block) => block.type === 'heading')
      .map((block) => ({ level: block.level, text: inlineToPlainText(block.inlines) }));

    assert.equal(headings[0].level, 1);
    assert.equal(headings[0].text, glassPortfolioMeta.name);

    const h2Texts = headings.filter((h) => h.level === 2).map((h) => h.text);
    assert.ok(h2Texts.includes('Rules for Agent'));
    assert.ok(h2Texts.includes('Active Customizations'));
    assert.ok(h2Texts.includes('File: src/components/glass-portfolio/types.ts'));
    assert.ok(h2Texts.includes('File: src/components/glass-portfolio/FloatingGlassNav.tsx'));
    assert.ok(h2Texts.includes('File: DESIGN.md'));

    const codeBlocks = blocks.filter((block) => block.type === 'code');
    assert.equal(codeBlocks.length, 4);
    assert.equal(codeBlocks[0].lang, 'ts');
    assert.equal(codeBlocks[0].fenceLength, 3);
    assert.match(codeBlocks[0].code, /Astra Optics/);

    assert.equal(codeBlocks[1].lang, 'ts');
    assert.match(codeBlocks[1].code, /export interface PortfolioMetric/);

    assert.equal(codeBlocks[2].lang, 'tsx');
    assert.equal(codeBlocks[2].code, navContent.trimEnd());

    const embeddedDesignBlock = codeBlocks[3];
    assert.equal(embeddedDesignBlock.lang, 'markdown');
    assert.equal(embeddedDesignBlock.fenceLength, 4);
    assert.match(embeddedDesignBlock.code, /^# DESIGN\.md — Liquid Glass Portfolio/);
    assert.match(embeddedDesignBlock.code, /## Extending This UI/);

    // Re-parse the embedded DESIGN.md payload to verify zero truncation or fence corruption
    const embeddedBlocks = parseMarkdown(embeddedDesignBlock.code);
    assert.ok(embeddedBlocks.some((block) => block.type === 'table'));
    assert.ok(
      embeddedBlocks.some(
        (block) =>
          block.type === 'heading' &&
          block.level === 2 &&
          inlineToPlainText(block.inlines) === 'Extending This UI',
      ),
    );
  });
});
