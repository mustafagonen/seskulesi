/**
 * Avatarın ortasındaki baş harfler: "Mustafa Gönen" → MG, "Barış" → B.
 * İkiden çok ad varsa ilk ve son adın harfi alınır. Botlardaki "(Bot)" eki sayılmaz.
 */
export function initials(name?: string | null): string {
  const words = (name ?? '')
    .replace(/\s*\(bot\)\s*$/i, '')
    .split(/[\s_.\-]+/)
    .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0])
    .filter((letter): letter is string => !!letter);
  if (!words.length) return '?';
  const picked = words.length > 1 ? words[0] + words[words.length - 1] : words[0];
  return picked.toLocaleUpperCase('tr-TR');
}
