// Arabic-Indic and Persian digits are common when a number is pasted from a phone.
export function toLatinDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** Parse a money amount typed with Latin or Arabic digits. Returns null when empty or invalid. */
export function parseAmount(input: string): number | null {
  const cleaned = toLatinDigits(input)
    .replace(/\u066B/g, '.')
    .replace(/[,\u066C\s]/g, '')
    .replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}
