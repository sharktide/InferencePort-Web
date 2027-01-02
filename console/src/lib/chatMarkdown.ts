/* Block-level Markdown for chat replies. Produces plain data; the playground renders it as React nodes. */

export type Block =
  | { t: "p"; text: string }
  | { t: "h"; level: number; text: string }
  | { t: "code"; lang: string; code: string }
  | { t: "quote"; blocks: Block[] }
  | { t: "list"; ordered: boolean; start: number; items: Block[][] }
  | { t: "hr" };

const RE_FENCE = /^( {0,3})(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const RE_HEAD = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const RE_HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const RE_QUOTE = /^ {0,3}>\s?(.*)$/;
const RE_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])(\s+)(.*)$/;
/** Replies are untrusted: beyond this depth, text is shown as it is. */
const MAX_DEPTH = 8;

const isOrdered = (marker: string) => /\d/.test(marker);

function startsBlock(line: string): boolean {
  return RE_FENCE.test(line) || RE_HEAD.test(line) || RE_HR.test(line) || RE_QUOTE.test(line) || RE_ITEM.test(line);
}

/** Width of the leading whitespace; a tab counts as 4. */
function indentOf(line: string): number {
  let n = 0;
  for (const c of line) {
    if (c === " ") n++;
    else if (c === "\t") n += 4;
    else break;
  }
  return n;
}

/** Remove up to `n` columns of leading whitespace, leaving the rest of the line (and its tabs) alone. */
function outdent(line: string, n: number): string {
  let i = 0;
  while (n > 0 && (line[i] === " " || line[i] === "\t")) n -= line[i++] === "\t" ? 4 : 1;
  return " ".repeat(Math.max(0, -n)) + line.slice(i);
}

export function parseBlocks(src: string, depth = 0): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  if (depth > MAX_DEPTH) return src.trim() ? [{ t: "p", text: src.trim() }] : [];
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = RE_FENCE.exec(line);
    if (fence) {
      // Closed by at least as many of the same character, so a longer fence can show a shorter one.
      // An unterminated fence (common while streaming) runs to the end of the input.
      const [, indent, ticks, lang] = fence;
      const close = new RegExp(`^ {0,3}${ticks[0]}{${ticks.length},}\\s*$`);
      const body: string[] = [];
      i++;
      while (i < lines.length && !close.test(lines[i])) {
        body.push(outdent(lines[i], indent.length));
        i++;
      }
      i++;
      out.push({ t: "code", lang, code: body.join("\n") });
      continue;
    }
    const head = RE_HEAD.exec(line);
    if (head) {
      out.push({ t: "h", level: head[1].length, text: head[2] });
      i++;
      continue;
    }
    if (RE_HR.test(line)) {
      out.push({ t: "hr" });
      i++;
      continue;
    }
    if (RE_QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length) {
        const m = RE_QUOTE.exec(lines[i]);
        if (!m) break;
        inner.push(m[1]);
        i++;
      }
      out.push({ t: "quote", blocks: parseBlocks(inner.join("\n"), depth + 1) });
      continue;
    }
    const first = RE_ITEM.exec(line);
    if (first) {
      const ordered = isOrdered(first[2]);
      const base = first[1].length;
      const items: string[][] = [];
      let width = 0; // where the current item's own text starts
      while (i < lines.length) {
        const cur = lines[i];
        const indent = indentOf(cur);
        const m = RE_ITEM.exec(cur);
        if (m && isOrdered(m[2]) === ordered && !RE_HR.test(cur) && (!items.length || m[1].length < Math.max(width, base + 1))) {
          items.push([m[4]]);
          // Models often indent nested content by 2 or 3 spaces, whatever the marker's width.
          width = m[1].length + Math.min(m[2].length + 1, 2);
          i++;
        } else if (cur.trim() && indent >= width) {
          items[items.length - 1].push(outdent(cur, width));
          i++;
        } else if (!cur.trim()) {
          // A blank line continues the list only if another item or indented content follows.
          let next = i;
          while (next < lines.length && !lines[next].trim()) next++;
          if (next >= lines.length) break;
          const after = lines[next];
          const item = RE_ITEM.exec(after);
          const same = !!item && isOrdered(item[2]) === ordered && !RE_HR.test(after);
          if (!same && indentOf(after) < width) break;
          items[items.length - 1].push("");
          i = next;
        } else if (!startsBlock(cur) && items[items.length - 1].at(-1)?.trim()) {
          items[items.length - 1].push(cur.trim()); // a wrapped line of the same item
          i++;
        } else break;
      }
      out.push({ t: "list", ordered, start: ordered ? parseInt(first[2], 10) : 1, items: items.map((x) => parseBlocks(x.join("\n"), depth + 1)) });
      continue;
    }
    const para: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    out.push({ t: "p", text: para.join("\n") });
  }
  return out;
}
