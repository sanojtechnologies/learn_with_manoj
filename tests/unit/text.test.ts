import { describe, expect, it } from 'vitest';
import { codeParts, opensWithDescription, spellNumber } from '@/lib/text';

describe('spellNumber', () => {
  it.each([
    [0, 'Zero'],
    [1, 'One'],
    [19, 'Nineteen'],
    [20, 'Twenty'],
    [21, 'Twenty-one'],
    [31, 'Thirty-one'],
    [99, 'Ninety-nine'],
    [100, '100'],
    [250, '250'],
  ])('spells %i as %s', (n, word) => {
    expect(spellNumber(n)).toBe(word);
  });
});

describe('codeParts', () => {
  it('returns the text unchanged when there is no code span', () => {
    expect(codeParts('plain text')).toEqual(['plain text']);
  });

  it('puts code spans at odd indexes', () => {
    expect(codeParts('use `npm test` and `vitest` now')).toEqual([
      'use ',
      'npm test',
      ' and ',
      'vitest',
      ' now',
    ]);
  });

  it('ignores empty backticks', () => {
    expect(codeParts('a `` b')).toEqual(['a `` b']);
  });
});

describe('opensWithDescription', () => {
  const description = 'Learn how caching works in **practice**.';

  it('is true when the first paragraph starts with the description', () => {
    expect(opensWithDescription('Learn how caching works in practice. More.', description)).toBe(true);
  });

  it('ignores Markdown punctuation and whitespace when comparing', () => {
    expect(opensWithDescription('Learn   how _caching_ works\nin `practice`. More.', description)).toBe(true);
  });

  it('skips imports, exports, JSX, headings, images and rules', () => {
    const body = [
      "import X from 'x';",
      "export const a = 1;",
      '<Callout>hi</Callout>',
      '# Heading',
      '![alt](img.png)',
      '---',
      'Learn how caching works in practice. Done.',
    ].join('\n\n');
    expect(opensWithDescription(body, description)).toBe(true);
  });

  it('is false when the first real paragraph differs', () => {
    expect(opensWithDescription('Something else entirely.', description)).toBe(false);
  });

  it('only compares the first 60 characters of the description', () => {
    const long = `${'a'.repeat(60)}ZZZ`;
    expect(opensWithDescription(`${'a'.repeat(60)}YYY`, long)).toBe(true);
    expect(opensWithDescription(`${'a'.repeat(59)}b`, long)).toBe(false);
  });

  it('treats an undefined body as empty', () => {
    expect(opensWithDescription(undefined, description)).toBe(false);
  });

  it('treats a body with no real paragraph as empty, so only an empty description matches', () => {
    expect(opensWithDescription('# Only a heading', description)).toBe(false);
    expect(opensWithDescription('# Only a heading', '')).toBe(true);
  });
});
