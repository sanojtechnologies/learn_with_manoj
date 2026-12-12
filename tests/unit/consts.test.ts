import { describe, expect, it } from 'vitest';
import * as consts from '@/consts';

describe('consts', () => {
  it('keeps the site identity', () => {
    expect(consts.SITE_URL).toBe('https://learnwithmanoj.com');
    expect(consts.SITE_TITLE).toBe('LearnwithManoj');
    expect(consts.SITE_LANG).toBe('en');
    expect(consts.SITE_LOCALE).toBe('en_US');
  });

  it('keeps the meta description inside the SERP budget', () => {
    expect(consts.SITE_DESCRIPTION.length).toBeLessThanOrEqual(145);
  });

  it('derives the YouTube URLs from the handle', () => {
    expect(consts.YT_CHANNEL_URL).toBe('https://www.youtube.com/@LearnwithManoj');
    expect(consts.YT_SUBSCRIBE_URL).toBe('https://www.youtube.com/@LearnwithManoj?sub_confirmation=1');
    expect(consts.YT_CHANNEL_ID).toMatch(/^UC[\w-]{22}$/u);
  });

  it('exposes only absolute profile URLs in SOCIAL', () => {
    expect(consts.SOCIAL).toEqual({
      youtube: consts.YT_CHANNEL_URL,
      sanoj: 'https://sanojtechnologies.com/',
    });
  });

  it('lists the five nav links with root-relative hrefs', () => {
    expect(consts.NAV_LINKS.map((l) => l.label)).toEqual(['Home', 'Blog', 'Videos', 'Topics', 'About']);
    for (const l of consts.NAV_LINKS) expect(l.href.startsWith('/')).toBe(true);
  });

  it('has no Search Console token and a default OG image', () => {
    expect(consts.GOOGLE_SITE_VERIFICATION).toBeUndefined();
    expect(consts.DEFAULT_OG_IMAGE).toBe('/og-default.png');
    expect(consts.AUTHOR_NAME).toBe('Manoj');
    expect(consts.SITE_TAGLINE).toBe('Never stop Learning.');
    expect(consts.AUTHOR_BIO).toContain('system design');
  });
});
