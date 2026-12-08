import { formatSql } from '@/lib/format-sql';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function CodeBlock({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <pre
      className={cn(
        'max-h-96 overflow-auto rounded-xl border bg-background/60 px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre',
        className,
      )}
    >
      {children}
    </pre>
  );
}

const JSON_TOKEN =
  /("(?:\\.|[^"\\])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:])/g;

function highlightJson(source: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let index = 0;
  for (const match of source.matchAll(JSON_TOKEN)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      nodes.push(source.slice(cursor, start));
    }
    const token = match[0];
    if (token.startsWith('"') && token.endsWith(':')) {
      const colonAt = token.lastIndexOf(':');
      nodes.push(
        <span key={index++} className="text-sky-600 dark:text-sky-400">
          {token.slice(0, colonAt)}
        </span>,
        <span key={index++} className="text-muted-foreground/70">
          {token.slice(colonAt)}
        </span>,
      );
    } else if (token.startsWith('"')) {
      nodes.push(
        <span key={index++} className="text-teal">
          {token}
        </span>,
      );
    } else if (token === 'true' || token === 'false') {
      nodes.push(
        <span key={index++} className="text-chart-5">
          {token}
        </span>,
      );
    } else if (token === 'null') {
      nodes.push(
        <span key={index++} className="text-muted-foreground italic">
          {token}
        </span>,
      );
    } else if (/^-?\d/.test(token)) {
      nodes.push(
        <span key={index++} className="text-chart-4">
          {token}
        </span>,
      );
    } else {
      nodes.push(
        <span key={index++} className="text-muted-foreground/70">
          {token}
        </span>,
      );
    }
    cursor = start + token.length;
  }
  if (cursor < source.length) {
    nodes.push(source.slice(cursor));
  }
  return nodes;
}

export function JsonBlock({
  value,
  className,
}: {
  value: unknown;
  className?: string;
}) {
  const formatted = JSON.stringify(value, null, 2) ?? 'null';
  return (
    <CodeBlock className={className}>{highlightJson(formatted)}</CodeBlock>
  );
}

const SQL_TOKEN =
  /('(?:''|[^'])*'|"(?:""|[^"])*"|\$[0-9nN]+|\?|\b(?:SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|USING|ON|AS|AND|OR|NOT|IN|IS|NULL|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|RETURNING|BEGIN|COMMIT|ROLLBACK|CREATE|ALTER|DROP|DISTINCT|COUNT|SUM|AVG|MIN|MAX|CASE|WHEN|THEN|ELSE|END|EXISTS|BETWEEN|LIKE|ILIKE|DESC|ASC|ON CONFLICT|DO NOTHING|DO UPDATE|TRUE|FALSE|COALESCE|CAST|NOW|INTERVAL|FOR|WITH|UNION|ALL|ANY|SOME|EXCEPT|INTERSECT)\b|-?\d+(?:\.\d+)?)/gi;

function highlightSql(source: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let index = 0;
  for (const match of source.matchAll(SQL_TOKEN)) {
    const start = match.index ?? 0;
    if (start > cursor) nodes.push(source.slice(cursor, start));
    const token = match[0];
    if (token.startsWith("'")) {
      nodes.push(
        <span key={index++} className="text-[#4cc9a4]">
          {token}
        </span>,
      );
    } else if (token.startsWith('"')) {
      nodes.push(
        <span key={index++} className="text-sky-700 dark:text-sky-300">
          {token}
        </span>,
      );
    } else if (token.startsWith('$') || token === '?') {
      nodes.push(
        <span key={index++} className="font-semibold text-[#f0b86e]">
          {token}
        </span>,
      );
    } else if (/^-?\d/.test(token)) {
      nodes.push(
        <span key={index++} className="text-chart-4">
          {token}
        </span>,
      );
    } else {
      nodes.push(
        <span key={index++} className="font-medium text-[#c792ea]">
          {token}
        </span>,
      );
    }
    cursor = start + token.length;
  }
  if (cursor < source.length) nodes.push(source.slice(cursor));
  return nodes;
}

export function SqlBlock({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const formatted = formatSql(value);
  return (
    <CodeBlock className={cn('whitespace-pre', className)}>
      {highlightSql(formatted)}
    </CodeBlock>
  );
}
