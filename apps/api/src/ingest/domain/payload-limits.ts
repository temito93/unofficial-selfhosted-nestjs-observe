/** Bounds apply to decoded JSON, in addition to the HTTP body byte limit. */
export const MAX_JSON_DEPTH = 128;
export const MAX_JSON_VALUES = 200_000;

/** Iterative validation: pathological input must not exhaust the JavaScript call stack. */
export function jsonComplexityError(root: unknown): string | null {
  const pending = [{ value: root, depth: 0 }];
  let visited = 0;
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (depth > MAX_JSON_DEPTH)
      return `JSON nesting exceeds ${MAX_JSON_DEPTH} levels`;
    visited++;
    if (visited > MAX_JSON_VALUES)
      return `JSON complexity exceeds ${MAX_JSON_VALUES} values`;
    if (typeof value !== 'object' || value === null) continue;
    const children: unknown[] = Array.isArray(value)
      ? value
      : Object.values(value);
    if (visited + pending.length + children.length > MAX_JSON_VALUES)
      return `JSON complexity exceeds ${MAX_JSON_VALUES} values`;
    for (const child of children)
      pending.push({ value: child, depth: depth + 1 });
  }
  return null;
}
