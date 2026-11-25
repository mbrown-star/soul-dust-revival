import { describe, it, expect } from "vitest";
import { xPostLength, postLength, fitsPlatform } from "./socialPlatforms";

describe("xPostLength", () => {
  it("counts plain Latin text character by character", () => {
    expect(xPostLength("hello world")).toBe(11);
  });

  it("counts a bare domain as 23, however long it is", () => {
    expect(xPostLength("souldustrevival.com")).toBe(23);
    expect(xPostLength("Visit souldustrevival.com today")).toBe(6 + 23 + 6);
    expect(xPostLength("x.co")).toBe(23);
  });

  it("counts an explicit URL with a path as 23", () => {
    expect(xPostLength("https://souldustrevival.com/studies/colossians-sample?week=1")).toBe(23);
    expect(xPostLength("go http://a.example/path now")).toBe(3 + 23 + 4);
  });

  it("leaves trailing punctuation outside the link", () => {
    expect(xPostLength("See souldustrevival.com.")).toBe(4 + 23 + 1);
    expect(xPostLength("(souldustrevival.com/blog)")).toBe(1 + 23 + 1);
  });

  it("does not treat emails, handles, verse numbers or abbreviations as links", () => {
    expect(xPostLength("me@souldustrevival.com")).toBe(3 + 19);
    expect(xPostLength("Psalm 3.3 and 119.25")).toBe(20);
    expect(xPostLength("e.g. this")).toBe(9);
    expect(xPostLength("end.Next")).toBe(8);
  });

  it("counts emoji as 2, including multi-code-point sequences", () => {
    expect(xPostLength("🙏")).toBe(2);
    expect(xPostLength("👍🏽")).toBe(2);
    expect(xPostLength("👨‍👩‍👧")).toBe(2);
    expect(xPostLength("hi 🔥")).toBe(5);
  });

  it("counts CJK as 2 and curly quotes and dashes as 1", () => {
    expect(xPostLength("神")).toBe(2);
    expect(xPostLength("“word” — ‘a’")).toBe(12);
  });

  it("matches X on the post it rejected on 2026-11-25 (278 raw, 282 on X)", () => {
    const post =
      "Colossians opens with thanksgiving: Paul thanking God for people he had only heard about. Jesus is not tired of you or disappointed in you. He gave thanks for you before you ever got it together. Try the free Colossians study and a Psalms devotional samples. souldustrevival.com";
    expect(post.length).toBe(278);
    expect(xPostLength(post)).toBe(282);
    expect(fitsPlatform("x", post)).toBe(false);
    expect(fitsPlatform("facebook", post)).toBe(true);
  });
});

describe("postLength", () => {
  it("uses plain character counts for Facebook and Instagram", () => {
    expect(postLength("facebook", "souldustrevival.com")).toBe(19);
    expect(postLength("instagram", "souldustrevival.com")).toBe(19);
  });
});
