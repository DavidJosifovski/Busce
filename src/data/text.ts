// Lets "cair", "čair" or "Чаир" all find the same Cyrillic stop name.
const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ѓ: 'g', е: 'e', ж: 'z', з: 'z', ѕ: 'dz', и: 'i', ј: 'j', к: 'k', л: 'l',
  љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ќ: 'k', у: 'u', ф: 'f', х: 'h', ц: 'c',
  ч: 'c', џ: 'dz', ш: 's',
};

export function fold(text: string): string {
  return text.toLowerCase()
    .replace(/[а-шѓѕјљњќџ]/g, (c) => CYR[c] ?? c)
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/dzh/g, 'dz').replace(/zh/g, 'z').replace(/sh/g, 's').replace(/ch/g, 'c').replace(/gj/g, 'g').replace(/kj/g, 'k')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export function matches(haystack: string, query: string): boolean {
  const h = fold(haystack);
  // "ts" for ц and "y" for ј are tried as alternatives, so a real т+с in a name still matches as typed.
  return fold(query).split(' ').every((w) => h.includes(w) || h.includes(w.replace(/ts/g, 'c').replace(/y/g, 'j')));
}

/** Lower is better. JSP writes the direction after "-КОН", which says where a stop leads, not what it is. */
export function rank(name: string, query: string): number {
  const own = name.split(/-\s*КОН /)[0];
  if (!matches(own, query)) return 2;
  return matches(own.split(' ')[0], query.split(' ')[0]) ? 0 : 1;
}
