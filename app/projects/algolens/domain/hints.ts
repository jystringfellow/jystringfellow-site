export function normalizeHintText(hint: string) {
  return hint
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\-*_`"'.,:;!?()[\]{}]/g, '')
    .trim();
}

export function dedupeHints(hints: string[]) {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const hint of hints) {
    const cleaned = hint.trim();
    if (!cleaned) {
      continue;
    }

    const key = normalizeHintText(cleaned);
    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    unique.push(cleaned);
  }

  return unique;
}
