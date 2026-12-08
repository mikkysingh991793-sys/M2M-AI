export interface ExtractedCodeBlock {
  id: string;
  lang: string;
  label: string;
  code: string;
  isComplete: boolean;
}

export interface ExtractedWebBuild {
  previewHtml: string | null;
  blocks: ExtractedCodeBlock[];
  hasIncompleteBlock: boolean;
}

function normalizeLang(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (clean === 'htm') return 'html';
  if (clean === 'js') return 'javascript';
  if (clean === 'ts') return 'typescript';
  if (clean === 'py') return 'python';
  return clean || 'code';
}

function buildLabelForLang(lang: string, index: number): string {
  switch (lang) {
    case 'html':
      return index === 0 ? 'index.html' : `page-${index + 1}.html`;
    case 'css':
      return index === 0 ? 'styles.css' : `styles-${index + 1}.css`;
    case 'javascript':
      return index === 0 ? 'app.js' : `script-${index + 1}.js`;
    case 'tsx':
      return index === 0 ? 'App.tsx' : `Component-${index + 1}.tsx`;
    case 'typescript':
      return index === 0 ? 'index.ts' : `module-${index + 1}.ts`;
    case 'jsx':
      return index === 0 ? 'App.jsx' : `Component-${index + 1}.jsx`;
    case 'python':
      return index === 0 ? 'main.py' : `module-${index + 1}.py`;
    case 'sql':
      return index === 0 ? 'schema.sql' : `query-${index + 1}.sql`;
    case 'svg':
      return index === 0 ? 'graphic.svg' : `graphic-${index + 1}.svg`;
    default:
      return `snippet-${index + 1}.${lang || 'txt'}`;
  }
}

export function extractWebBuildFromMarkdown(
  markdown: string,
  allowIncompleteFallback = false
): ExtractedWebBuild {
  if (!markdown.trim()) {
    return { previewHtml: null, blocks: [], hasIncompleteBlock: false };
  }

  const blocks: ExtractedCodeBlock[] = [];
  const completeRegex = /```([a-zA-Z0-9_+-]*)\s*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let lastIndex = 0;

  while ((match = completeRegex.exec(markdown)) !== null) {
    const lang = normalizeLang(match[1] || '');
    const code = match[2].trim();
    if (code) {
      blocks.push({
        id: `block_${blocks.length}`,
        lang,
        label: buildLabelForLang(lang, blocks.length),
        code,
        isComplete: true,
      });
    }
    lastIndex = completeRegex.lastIndex;
  }

  // Check if there is an open/streaming code fence at the tail
  let hasIncompleteBlock = false;
  const tail = markdown.slice(lastIndex);
  const openFenceMatch = tail.match(/```([a-zA-Z0-9_+-]*)\s*\n([\s\S]*)$/);
  if (openFenceMatch) {
    hasIncompleteBlock = true;
    const lang = normalizeLang(openFenceMatch[1] || '');
    const code = openFenceMatch[2];
    if (code.trim()) {
      blocks.push({
        id: `block_${blocks.length}`,
        lang,
        label: buildLabelForLang(lang, blocks.length),
        code,
        isComplete: allowIncompleteFallback,
      });
    }
  }

  const eligibleBlocks = allowIncompleteFallback
    ? blocks
    : blocks.filter((b) => b.isComplete);
  const htmlBlocks = eligibleBlocks.filter((b) => b.lang === 'html');
  const cssBlocks = eligibleBlocks.filter((b) => b.lang === 'css');
  const jsBlocks = eligibleBlocks.filter((b) => b.lang === 'javascript');
  const svgBlocks = eligibleBlocks.filter((b) => b.lang === 'svg');

  let previewHtml: string | null = null;

  const fullDocHtml = htmlBlocks.find(
    (b) => /<!doctype\s+html/i.test(b.code) || /<html[\s>]/i.test(b.code)
  );

  if (fullDocHtml) {
    let code = fullDocHtml.code.trim();
    if (allowIncompleteFallback && !/<\/html>/i.test(code)) {
      if (/<body[\s>]/i.test(code) && !/<\/body>/i.test(code)) {
        code += '\n</body>';
      }
      code += '\n</html>';
    }
    previewHtml = code;
  } else if (htmlBlocks.length > 0) {
    const bodyHtml = htmlBlocks.map((b) => b.code).join('\n');
    const styleTag =
      cssBlocks.length > 0
        ? `<style>\n${cssBlocks.map((b) => b.code).join('\n\n')}\n</style>`
        : '';
    const scriptTag =
      jsBlocks.length > 0
        ? `<script>\n${jsBlocks.map((b) => b.code).join('\n\n')}\n</script>`
        : '';

    previewHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>M2M AI Live Preview</title>
  <style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;}</style>
  ${styleTag}
</head>
<body>
${bodyHtml}
${scriptTag}
</body>
</html>`;
  } else if (svgBlocks.length > 0) {
    previewHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>M2M AI SVG Preview</title>
  <style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;padding:24px;box-sizing:border-box;}</style>
</head>
<body>
${svgBlocks[0].code}
</body>
</html>`;
  } else {
    // Raw HTML outside markdown fences fallback
    const rawHtmlMatch = markdown.match(/<!DOCTYPE\s+html[\s\S]*?<\/html>/i);
    if (rawHtmlMatch?.[0]) {
      previewHtml = rawHtmlMatch[0];
    }
  }

  return { previewHtml, blocks, hasIncompleteBlock };
}
