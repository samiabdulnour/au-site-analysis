// An ArcGIS `where` clause, turned into the same question for the local copy.
//
// Only what can be answered the same way is taken: field names, numbers and
// strings compared, IN, LIKE, IS NULL, BETWEEN, AND / OR / NOT and brackets,
// UPPER() and LOWER(). Anything else (a date, a function, arithmetic) throws
// Unsupported, and the caller asks the live service as it always did. Strings
// and numbers never reach the SQL text: they are bound, so an address typed
// into the page cannot be read as anything but a value.

export class Unsupported extends Error {}

export interface FieldDef { name: string; type: string }

export interface Translated {
  sql: string;
  params: (string | number)[];
  /** The fields the clause names, as the layer spells them. */
  fields: string[];
  /** Whether the clause compares text, where the service's handling of case decides the answer. */
  text: boolean;
}

type Tok =
  | { t: 'id'; v: string }
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'op'; v: string }
  | { t: '(' } | { t: ')' } | { t: ',' };

const KEYWORDS = new Set(['AND', 'OR', 'NOT', 'IN', 'LIKE', 'IS', 'NULL', 'BETWEEN', 'UPPER', 'LOWER']);

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(' || c === ')' || c === ',') { out.push({ t: c } as Tok); i++; continue; }
    if (c === "'") {
      let v = '';
      i++;
      for (;;) {
        if (i >= s.length) throw new Unsupported('unterminated string');
        if (s[i] === "'") {
          if (s[i + 1] === "'") { v += "'"; i += 2; continue; }
          i++;
          break;
        }
        v += s[i++];
      }
      out.push({ t: 'str', v });
      continue;
    }
    if (c === '"') {
      const end = s.indexOf('"', i + 1);
      if (end < 0) throw new Unsupported('unterminated name');
      out.push({ t: 'id', v: s.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const num = /^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s.slice(i));
    // A minus is a sign only where a value can start, not after one.
    const last = out[out.length - 1];
    const valueBefore = last && (last.t === 'id' || last.t === 'num' || last.t === 'str' || last.t === ')');
    if (num && !(c === '-' && valueBefore)) { out.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue; }
    const op = /^(<>|!=|<=|>=|=|<|>)/.exec(s.slice(i));
    if (op) { out.push({ t: 'op', v: op[0] === '!=' ? '<>' : op[0] }); i += op[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(s.slice(i));
    if (id) { out.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
    throw new Unsupported(`unexpected "${c}"`);
  }
  return out;
}

/**
 * `where` as SQL over the copy's table. `ci` says the service compares text
 * without regard to case (found out when the layer was copied), so the copy
 * does too.
 */
export function translateWhere(where: string, fields: FieldDef[], ci: boolean): Translated {
  const toks = tokenize(where);
  const byName = new Map(fields.map((f) => [f.name.toLowerCase(), f]));
  const params: (string | number)[] = [];
  const used = new Set<string>();
  let p = 0;

  const peek = () => toks[p];
  const isKw = (k: string) => { const t = toks[p]; return t?.t === 'id' && t.v.toUpperCase() === k; };
  const eatKw = (k: string) => { if (isKw(k)) { p++; return true; } return false; };
  const need = (t: string) => { if (toks[p]?.t !== t) throw new Unsupported(`expected ${t}`); p++; };

  /** A value: a field, a number, a string, or UPPER/LOWER of one. `text` says it is text. */
  function operand(): { sql: string; text: boolean } {
    const t = toks[p];
    if (!t) throw new Unsupported('ended early');
    if (t.t === 'num') { p++; params.push(t.v); return { sql: '?', text: false }; }
    if (t.t === 'str') { p++; params.push(t.v); return { sql: '?', text: true }; }
    if (t.t === 'id') {
      const up = t.v.toUpperCase();
      if ((up === 'UPPER' || up === 'LOWER') && toks[p + 1]?.t === '(') {
        p += 2;
        const inner = operand();
        need(')');
        return { sql: `${up}(${inner.sql})`, text: true };
      }
      if (KEYWORDS.has(up)) throw new Unsupported(`"${t.v}" where a value belongs`);
      // "table.field" is what a joined layer calls its fields; the copy has the last part.
      const f = byName.get(t.v.toLowerCase());
      if (!f) throw new Unsupported(`unknown field ${t.v}`);
      if (/Date|Blob|Raster|XML|Geometry/i.test(f.type)) throw new Unsupported(`field ${f.name} is a ${f.type}`);
      p++;
      used.add(f.name);
      return { sql: `"${f.name.replace(/"/g, '""')}"`, text: /String|GUID|GlobalID/i.test(f.type) };
    }
    throw new Unsupported('a value was expected');
  }

  let textCompared = false;
  const collate = (text: boolean) => { if (text) textCompared = true; return ci && text ? ' COLLATE NOCASE' : ''; };

  function predicate(): string {
    if (peek()?.t === '(') {
      // A bracket opens either a grouped condition or, rarely, a bracketed value; only the first is taken.
      p++;
      const inner = or();
      need(')');
      return `(${inner})`;
    }
    const left = operand();
    const not = eatKw('NOT');
    if (eatKw('IN')) {
      need('(');
      const items: string[] = [];
      let text = left.text;
      for (;;) {
        const t = toks[p];
        if (t?.t !== 'num' && t?.t !== 'str') throw new Unsupported('IN takes plain values');
        if (t.t === 'str') text = true;
        params.push(t.v);
        items.push('?');
        p++;
        if (toks[p]?.t === ',') { p++; continue; }
        break;
      }
      need(')');
      return `(${left.sql}${collate(text)}) ${not ? 'NOT ' : ''}IN (${items.join(',')})`;
    }
    if (eatKw('LIKE')) {
      const t = toks[p];
      if (t?.t !== 'str') throw new Unsupported('LIKE takes a string');
      p++;
      if (toks[p]?.t === 'id' && (toks[p] as any).v.toUpperCase() === 'ESCAPE') throw new Unsupported('LIKE … ESCAPE');
      params.push(t.v);
      textCompared = true;
      // The connection's case_sensitive_like pragma (set from `ci`) decides the case.
      return `${left.sql} ${not ? 'NOT ' : ''}LIKE ?`;
    }
    if (eatKw('BETWEEN')) {
      const lo = operand();
      if (!eatKw('AND')) throw new Unsupported('BETWEEN … AND');
      const hi = operand();
      const c = collate(left.text || lo.text || hi.text);
      return `${left.sql} ${not ? 'NOT ' : ''}BETWEEN ${lo.sql}${c} AND ${hi.sql}${c}`;
    }
    if (not) throw new Unsupported('NOT before an operator');
    if (eatKw('IS')) {
      const neg = eatKw('NOT');
      if (!eatKw('NULL')) throw new Unsupported('IS takes NULL');
      return `${left.sql} IS ${neg ? 'NOT ' : ''}NULL`;
    }
    const t = toks[p];
    if (t?.t !== 'op') throw new Unsupported('a comparison was expected');
    p++;
    const right = operand();
    return `${left.sql} ${t.v} ${right.sql}${collate(left.text || right.text)}`;
  }

  function not(): string { return eatKw('NOT') ? `NOT ${not()}` : predicate(); }
  function and(): string { let s = not(); while (eatKw('AND')) s = `${s} AND ${not()}`; return s; }
  function or(): string { let s = and(); while (eatKw('OR')) s = `${s} OR ${and()}`; return s; }

  const sql = or();
  if (p !== toks.length) throw new Unsupported('more after the end of the clause');
  return { sql, params, fields: [...used], text: textCompared };
}

/** The field-like words of a clause, for noting which fields are searched on (before any copy exists). */
export function wordsOf(where: string): string[] {
  try {
    return [...new Set(tokenize(where).filter((t): t is { t: 'id'; v: string } => t.t === 'id')
      .map((t) => t.v).filter((v) => !KEYWORDS.has(v.toUpperCase())))];
  } catch { return []; }
}
