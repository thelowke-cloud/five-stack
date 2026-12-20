// Round 5: subject-verb agreement for team names in generated text. "The enemy team wins", "Kestrel wins",
// "Northside Falcons win". A name that ends in a plural -s takes the plural verb; anything else is one team.
const SINGULAR: Record<string, string> = {
  win: 'wins', take: 'takes', file: 'files', beat: 'beats', lose: 'loses', drop: 'drops', get: 'gets', have: 'has',
  were: 'was', are: 'is', play: 'plays', go: 'goes', do: 'does', look: 'looks', need: 'needs', want: 'wants', hold: 'holds',
};
export function isPluralName(name: string): boolean {
  const n = name.trim();
  return /[^s'’]s$/i.test(n) && !/(ss|us|is)$/i.test(n);
}
function escapeRe(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
/** Make every "<subject> <verb>" in the text agree with the subject. */
export function agree(text: string, subject: string): string {
  if (!subject || isPluralName(subject)) return text;
  const re = new RegExp(`(${escapeRe(subject)}) (${Object.keys(SINGULAR).join('|')})\\b`, 'gi');
  return text.replace(re, (_m, s: string, v: string) => `${s} ${SINGULAR[v.toLowerCase()]}`);
}
/** Capitalise the first letter of each sentence ("the enemy team" at the start of one). */
export function sentenceCase(text: string): string {
  return text.replace(/(^|[.!?]\s+)([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}
