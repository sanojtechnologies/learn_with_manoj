/** Pure text helpers used by the pages and layouts. */

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** A count as a capitalised word ("Thirty-one"); digits from 100 up. */
export function spellNumber(n: number): string {
  if (n >= 100) return String(n);
  const word = n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Split on Markdown code spans: odd entries are the code. */
export function codeParts(text: string): string[] {
  return text.split(/`([^`]+)`/u);
}

const plain = (text: string): string =>
  text.replace(/[`*_\\[\]]/gu, '').replace(/\s+/gu, ' ').trim();

/** Whether a post body's first paragraph already opens with its description. */
export function opensWithDescription(body: string | undefined, description: string): boolean {
  const firstParagraph = (body ?? '')
    .split(/\n\s*\n/u)
    .map((p) => p.trim())
    .find((p) => p && !/^(import |export |<|#|!\[|---)/u.test(p));
  return plain(firstParagraph ?? '').startsWith(plain(description).slice(0, 60));
}
