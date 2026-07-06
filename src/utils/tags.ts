export interface ParsedTag {
  raw: string;
  normalized: string;  // spaces → underscores
  isExclusion: boolean; // starts with -
}

export function parseTagInput(input: string): ParsedTag {
  const trimmed = input.trim();
  const isExclusion = trimmed.startsWith('-');
  const raw = isExclusion ? trimmed.slice(1).trim() : trimmed;
  const normalized = raw.replace(/\s+/g, '_');
  return { raw: isExclusion ? `-${normalized}` : normalized, normalized, isExclusion };
}

export function tagsToQueryString(tags: ParsedTag[]): string {
  return tags.map(t => t.isExclusion ? `-${t.normalized}` : t.normalized).join('+');
}

export function formatTagsForDisplay(tags: ParsedTag[]): string {
  return tags.map(t => t.isExclusion ? `-${t.normalized}` : t.normalized).join(' ');
}
