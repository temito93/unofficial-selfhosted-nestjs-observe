export function parseRecipients(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\n,;]+/)
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}
