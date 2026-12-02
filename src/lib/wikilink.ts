// Client-safe helpers for Obsidian-style [[wikilink]] authoring in the editor.

export interface LinkContext {
  /** Index of the opening `[[` */
  start: number;
  /** Index just past the link: after `]]` when closed, otherwise the cursor */
  end: number;
  /** Text between `[[` and the cursor */
  query: string;
  /** Existing display text (after `|`) behind the cursor, if any */
  alias: string;
  closed: boolean;
  /** True when the cursor is in the display text part */
  inAlias: boolean;
}

export interface LinkableNote {
  title: string;
  slug: string;
  category: string;
  aliases: string[];
}

export interface LinkMatch {
  note: LinkableNote;
  /** Set when the note matched on one of its aliases */
  alias?: string;
  score: number;
}

/** Describes the wikilink surrounding the cursor, or null if the cursor is not in one. */
export function findLinkContext(text: string, cursor: number): LinkContext | null {
  const lineStart = text.lastIndexOf('\n', cursor - 1) + 1;
  let lineEnd = text.indexOf('\n', cursor);
  if (lineEnd === -1) lineEnd = text.length;

  const before = text.slice(lineStart, cursor);
  const open = before.lastIndexOf('[[');
  if (open === -1) return null;
  const query = before.slice(open + 2);
  if (query.includes(']')) return null;

  const start = lineStart + open;
  if (text[start - 1] === '!') return null; // image embed

  const after = text.slice(cursor, lineEnd);
  const close = after.indexOf(']]');
  const nextOpen = after.indexOf('[[');
  const closed = close !== -1 && (nextOpen === -1 || close < nextOpen);
  const tail = closed ? after.slice(0, close) : '';
  const pipe = tail.indexOf('|');

  return {
    start,
    end: closed ? cursor + close + 2 : cursor,
    query,
    alias: pipe === -1 ? '' : tail.slice(pipe + 1),
    closed,
    inAlias: query.includes('|'),
  };
}

export function buildWikilink(target: string, alias?: string): string {
  const cleanAlias = (alias || '').trim();
  return cleanAlias && cleanAlias !== target ? `[[${target}|${cleanAlias}]]` : `[[${target}]]`;
}

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (haystack[j] === needle[i]) i++;
  }
  return i === needle.length;
}

function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const skipA = a.length >= b.length ? 1 : 0;
  const skipB = b.length >= a.length ? 1 : 0;
  return a.slice(i + skipA) === b.slice(i + skipB);
}

export function scoreText(query: string, candidate: string): number {
  const q = normalize(query);
  const c = normalize(candidate);
  if (!q) return 1;
  if (c === q) return 100;
  if (c.startsWith(q)) return 90;
  const words = c.split(/[^a-z0-9]+/).filter(Boolean);
  if (words.some(w => w.startsWith(q))) return 80;
  if (c.includes(q)) return 70;
  const parts = q.split(/\s+/);
  if (parts.length > 1 && parts.every(p => words.some(w => w.startsWith(p)))) return 65;
  if (q.length >= 4 && words.some(w => withinOneEdit(w, q))) return 50;
  if (q.length >= 3 && isSubsequence(q.replace(/\s+/g, ''), c)) return 30;
  return 0;
}

/** Ranks notes by title and aliases. Ties keep shorter titles first; an empty query keeps input order. */
export function rankNotes(notes: LinkableNote[], query: string, limit = 30): LinkMatch[] {
  if (!query.trim()) return notes.slice(0, limit).map(note => ({ note, score: 1 }));

  const matches: LinkMatch[] = [];
  for (const note of notes) {
    let best: LinkMatch = { note, score: scoreText(query, note.title) };
    for (const alias of note.aliases) {
      const score = scoreText(query, alias) - 1; // prefer title matches
      if (score > best.score) best = { note, alias, score };
    }
    if (best.score > 0) matches.push(best);
  }

  return matches
    .sort((a, b) => b.score - a.score || a.note.title.length - b.note.title.length || a.note.title.localeCompare(b.note.title))
    .slice(0, limit);
}

export function extractLinkHeadings(markdown: string): Array<{ level: number; text: string }> {
  const headings: Array<{ level: number; text: string }> = [];
  const body = (markdown || '').replace(/```[\s\S]*?```/g, '');
  for (const line of body.split('\n')) {
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const text = match[2]
      .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
      .replace(/[*_`]/g, '')
      .replace(/\[\^[^\]]+\]/g, '')
      .trim();
    if (text) headings.push({ level: match[1].length, text });
  }
  return headings;
}
