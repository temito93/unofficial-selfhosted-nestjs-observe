const TOKEN_RE =
  /'(?:''|[^'])*'|"(?:""|[^"])*"|\$[0-9nN]+|\?|[().,]|\s+|[^\s().,'"?]+/g;

const MULTI_WORD_CLAUSES: ReadonlyArray<readonly string[]> = [
  ['LEFT', 'OUTER', 'JOIN'],
  ['RIGHT', 'OUTER', 'JOIN'],
  ['FULL', 'OUTER', 'JOIN'],
  ['DO', 'UPDATE', 'SET'],
  ['LEFT', 'JOIN'],
  ['RIGHT', 'JOIN'],
  ['INNER', 'JOIN'],
  ['FULL', 'JOIN'],
  ['CROSS', 'JOIN'],
  ['GROUP', 'BY'],
  ['ORDER', 'BY'],
  ['INSERT', 'INTO'],
  ['DELETE', 'FROM'],
  ['ON', 'CONFLICT'],
  ['DO', 'NOTHING'],
  ['UNION', 'ALL'],
];

const SINGLE_WORD_CLAUSES = new Set([
  'SELECT',
  'FROM',
  'JOIN',
  'WHERE',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'VALUES',
  'UPDATE',
  'SET',
  'RETURNING',
  'UNION',
  'WITH',
]);

const CONTINUATION_CLAUSES = new Set(['AND', 'OR']);

const SQL_KEYWORDS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'INSERT',
  'INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE',
  'JOIN',
  'LEFT',
  'RIGHT',
  'INNER',
  'OUTER',
  'FULL',
  'CROSS',
  'USING',
  'ON',
  'AS',
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS',
  'NULL',
  'ORDER',
  'BY',
  'GROUP',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'RETURNING',
  'BEGIN',
  'COMMIT',
  'ROLLBACK',
  'CREATE',
  'ALTER',
  'DROP',
  'DISTINCT',
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'EXISTS',
  'BETWEEN',
  'LIKE',
  'ILIKE',
  'DESC',
  'ASC',
  'CONFLICT',
  'DO',
  'NOTHING',
  'TRUE',
  'FALSE',
  'COALESCE',
  'CAST',
  'NOW',
  'INTERVAL',
  'FOR',
  'WITH',
  'UNION',
  'ALL',
  'ANY',
  'SOME',
  'EXCEPT',
  'INTERSECT',
]);

const WRAPPABLE_LIST_CLAUSES = new Set(['SELECT', 'SET', 'ORDER BY']);
const WRAP_LINE_WIDTH = 78;

function tokenize(raw: string): string[] {
  const rawTokens = raw.match(TOKEN_RE) ?? [];
  const tokens: string[] = [];
  for (const token of rawTokens) {
    if (/^\s+$/.test(token)) continue;
    tokens.push(token);
  }
  return tokens;
}

function formatWord(token: string): string {
  if (token.startsWith("'") || token.startsWith('"') || token.startsWith('$')) {
    return token;
  }
  const upper = token.toUpperCase();
  return SQL_KEYWORDS.has(upper) ? upper : token;
}

function matchMultiClause(
  tokens: readonly string[],
  index: number,
): readonly string[] | null {
  for (const words of MULTI_WORD_CLAUSES) {
    if (index + words.length > tokens.length) continue;
    let matches = true;
    for (let offset = 0; offset < words.length; offset++) {
      const tok = tokens[index + offset];
      if (!tok || tok.toUpperCase() !== words[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) return words;
  }
  return null;
}

const SPACE_BEFORE_PAREN = new Set([
  'IN',
  'NOT',
  'AND',
  'OR',
  'VALUES',
  'WHERE',
  'ON',
  'AS',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'EXISTS',
  'ANY',
  'ALL',
  'SOME',
  'RETURNING',
  'USING',
]);

function appendToken(line: string, token: string): string {
  if (!line) return token;
  const prev = line[line.length - 1];
  if (
    token === '.' ||
    prev === '.' ||
    token === ',' ||
    token === ')' ||
    prev === '('
  ) {
    return `${line}${token}`;
  }
  if (token === '(') {
    const tail = line.split(/\s+/).at(-1) ?? '';
    if (
      /^[A-Za-z_][A-Za-z0-9_]*$/.test(tail) &&
      !SPACE_BEFORE_PAREN.has(tail.toUpperCase())
    ) {
      return `${line}${token}`;
    }
  }
  return `${line} ${token}`;
}

function splitTopLevelCommas(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let start = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inSingle) {
      if (ch === "'" && body[i + 1] === "'") {
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '"' && body[i + 1] === '"') {
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
    } else if (ch === ',' && depth === 0) {
      parts.push(body.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(body.slice(start).trim());
  return parts.filter(Boolean);
}

function wrapClauseItems(clause: string, body: string): string[] {
  const items = splitTopLevelCommas(body);
  if (items.length <= 3) {
    return [body ? `${clause} ${body}` : clause];
  }
  const lines = [clause];
  let current = '';
  for (let i = 0; i < items.length; i++) {
    const piece = i < items.length - 1 ? `${items[i]},` : items[i];
    if (!current) {
      current = `  ${piece}`;
    } else if (current.length + 1 + piece.length <= WRAP_LINE_WIDTH) {
      current = `${current} ${piece}`;
    } else {
      lines.push(current);
      current = `  ${piece}`;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Pretty-prints an agent SQL statement by breaking top-level clauses onto new
 * lines, indenting `AND`/`OR`, and wrapping wide column lists while leaving
 * quoted identifiers and literals untouched.
 */
export function formatSql(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const tokens = tokenize(trimmed);
  if (tokens.length === 0) return trimmed;

  const sections: Array<{ clause: string; indent: boolean; body: string }> = [];
  let current = { clause: '', indent: false, body: '' };
  let depth = 0;

  const pushCurrent = () => {
    if (current.clause || current.body) {
      sections.push(current);
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (depth === 0) {
      const multi = matchMultiClause(tokens, i);
      if (multi) {
        pushCurrent();
        current = { clause: multi.join(' '), indent: false, body: '' };
        i += multi.length - 1;
        continue;
      }
      const upper = token.toUpperCase();
      if (SINGLE_WORD_CLAUSES.has(upper)) {
        pushCurrent();
        current = { clause: upper, indent: false, body: '' };
        continue;
      }
      if (CONTINUATION_CLAUSES.has(upper) && (current.clause || current.body)) {
        pushCurrent();
        current = { clause: upper, indent: true, body: '' };
        continue;
      }
    }

    if (token === '(') {
      depth++;
      current.body = appendToken(current.body, token);
      continue;
    }
    if (token === ')') {
      depth = Math.max(0, depth - 1);
      current.body = appendToken(current.body, token);
      continue;
    }
    current.body = appendToken(current.body, formatWord(token));
  }
  pushCurrent();

  if (sections.length === 0) return trimmed;

  const outputLines: string[] = [];
  for (const section of sections) {
    if (!section.clause) {
      outputLines.push(section.body);
      continue;
    }
    if (!section.indent && WRAPPABLE_LIST_CLAUSES.has(section.clause)) {
      outputLines.push(...wrapClauseItems(section.clause, section.body));
      continue;
    }
    const prefix = section.indent ? '  ' : '';
    outputLines.push(
      section.body
        ? `${prefix}${section.clause} ${section.body}`
        : `${prefix}${section.clause}`,
    );
  }
  return outputLines.join('\n');
}
