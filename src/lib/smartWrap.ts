/**
 * Segments Thai text into real word boundaries using Intl.Segmenter and inserts
 * zero-width spaces (\u200B) at safe wrap points (avoiding punctuation orphans)
 * so long Thai names and messages wrap cleanly at word boundaries.
 */
export function formatSmartWrap(text?: string | null): string {
  if (!text) return "";
  if (typeof Intl === "undefined" || !("Segmenter" in Intl)) {
    return text;
  }

  try {
    const segmenter = new Intl.Segmenter("th", { granularity: "word" });
    const segments = Array.from(segmenter.segment(text), (s) => s.segment);

    let out = "";
    for (let i = 0; i < segments.length; i++) {
      const cur = segments[i];
      const prev = segments[i - 1];

      const hasThai = /[\u0E00-\u0E7F]/.test((prev || "") + cur);
      const isSpace = /\s$/.test(prev || "") || /^\s/.test(cur);
      const startsWithClosingPunct = /^[!?,.:;)\]}'"”’ๆฯ]/.test(cur);
      const endsWithOpeningPunct = /[([{'"“‘]$/.test(prev || "");

      if (
        i > 0 &&
        hasThai &&
        !isSpace &&
        !startsWithClosingPunct &&
        !endsWithOpeningPunct
      ) {
        out += "\u200B";
      }
      out += cur;
    }

    return out;
  } catch {
    return text;
  }
}
