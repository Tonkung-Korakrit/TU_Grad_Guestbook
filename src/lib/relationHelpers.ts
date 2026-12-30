export function isSpecialPinkTag(tag?: string | null): boolean {
  return Boolean(tag && tag.trim().toLowerCase() === "ivy-chan");
}

export function formatRelationTagDisplay(tag: string): string {
  return isSpecialPinkTag(tag) ? `${tag.trim()} 💖` : tag;
}

export function getRelationBadgeColorClass(tag?: string | null): string {
  return isSpecialPinkTag(tag)
    ? "bg-pink-500/20 text-pink-300 ring-1 ring-pink-400/45"
    : "bg-white/10 text-emerald-300";
}
