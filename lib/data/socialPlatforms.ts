export type SocialPlatform = "x" | "facebook" | "instagram";

/**
 * Character limits shown live in the post composer. X's limit is a hard
 * API rejection if exceeded; Facebook's is generous enough it's rarely hit
 * in practice but is still enforced by their API; Instagram's is a genuine
 * caption cap. Source: each platform's current developer documentation —
 * worth double-checking these numbers occasionally, since platforms do
 * change them (X's limit in particular has shifted with product changes).
 */
export const PLATFORM_LIMITS: Record<SocialPlatform, number> = {
  x: 280,
  facebook: 63_206,
  instagram: 2_200,
};

export const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  x: "X",
  facebook: "Facebook",
  instagram: "Instagram",
};

export const ALL_PLATFORMS: SocialPlatform[] = ["x", "facebook", "instagram"];

/** X shortens every link to a t.co URL, which always counts as this many characters. */
export const X_LINK_LENGTH = 23;

/**
 * Domains X turns into links even without "http(s)://". X recognizes every
 * real TLD; this list covers the ones a post here would plausibly contain.
 * A bare domain on a TLD not listed is counted character by character,
 * which is what X does for text it doesn't recognize as a link.
 */
const BARE_DOMAIN_TLDS = [
  "com", "org", "net", "io", "co", "us", "uk", "ca", "au", "app", "dev", "info",
  "edu", "gov", "church", "bible", "faith", "christian", "ministries", "me", "tv",
  "ly", "gl", "gg", "ai", "xyz", "site", "online", "store", "shop", "blog", "news",
  "link", "page", "life", "today", "world",
];

// A link starts at a word boundary (not inside an email, @handle or another
// word), is either an explicit http(s) URL or a bare domain on a known TLD,
// and may carry a port and a path.
const X_LINK_PATTERN = new RegExp(
  String.raw`(?<![\w@.\/-])(?:https?:\/\/[^\s]+|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:${BARE_DOMAIN_TLDS.join("|")})(?![a-z0-9-])(?::\d+)?(?:\/[^\s]*)?)`,
  "giu"
);

// Punctuation X leaves outside a link when it ends one ("see example.com/a.").
const TRAILING_LINK_PUNCTUATION = /[.,!?:;'")\]]+$/u;

/**
 * Code point ranges X counts as 1 character; everything else (CJK, most
 * symbols, emoji) counts as 2. From X's published counting rules
 * (twitter-text v3 config).
 */
const X_SINGLE_WEIGHT_RANGES: readonly [number, number][] = [
  [0x0000, 0x10ff],
  [0x2000, 0x200d],
  [0x2010, 0x201f],
  [0x2032, 0x2037],
];

function xCodePointWeight(codePoint: number): number {
  return X_SINGLE_WEIGHT_RANGES.some(([lo, hi]) => codePoint >= lo && codePoint <= hi) ? 1 : 2;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function xTextWeight(text: string): number {
  let total = 0;
  for (const { segment } of graphemes.segment(text)) {
    // An emoji, including skin tones and multi-person ZWJ sequences, counts as 2.
    if (/\p{Extended_Pictographic}/u.test(segment)) {
      total += 2;
      continue;
    }
    for (const char of segment) total += xCodePointWeight(char.codePointAt(0) ?? 0);
  }
  return total;
}

/**
 * Length of a post as X counts it against its 280 limit: text is
 * NFC-normalized, every link (with or without "https://") counts as 23, and
 * emoji and most non-Latin characters count as 2.
 */
export function xPostLength(text: string): number {
  const normalized = text.normalize("NFC");
  let total = 0;
  let last = 0;
  for (const match of normalized.matchAll(X_LINK_PATTERN)) {
    const link = match[0].replace(TRAILING_LINK_PUNCTUATION, "");
    total += xTextWeight(normalized.slice(last, match.index)) + X_LINK_LENGTH;
    last = match.index + link.length;
  }
  return total + xTextWeight(normalized.slice(last));
}

/**
 * Length of a post as the given platform counts it. Facebook and Instagram
 * count characters plainly; X has its own rules (see xPostLength).
 */
export function postLength(platform: SocialPlatform, text: string): number {
  return platform === "x" ? xPostLength(text) : text.length;
}

export function fitsPlatform(platform: SocialPlatform, text: string): boolean {
  return postLength(platform, text) <= PLATFORM_LIMITS[platform];
}
