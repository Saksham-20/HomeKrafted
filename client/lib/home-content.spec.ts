import { isSitePath, resolveHomeCopy } from "./home-content";
import { SEASON } from "./season";

describe("resolveHomeCopy", () => {
  it("is the season's copy when nothing is overridden", () => {
    const copy = resolveHomeCopy(undefined);
    expect(copy.hero).toEqual(SEASON.hero);
    expect(copy.promos[0].title).toBe(SEASON.promos[0].title);
  });

  it("lays overrides over the defaults, keeping pictures and anything left blank", () => {
    const copy = resolveHomeCopy({ heroTitle: "Lohri, made at home", promos: [{}, { ctaHref: "/hamper", title: "" }] });
    expect(copy.hero).toEqual({ title: "Lohri, made at home", body: SEASON.hero.body });
    expect(copy.promos[1]).toEqual({ ...SEASON.promos[1], cta: { label: SEASON.promos[1].cta.label, href: "/hamper" } });
  });
});

describe("isSitePath", () => {
  it.each([["/gifts", true], ["/#winter-edit", true], ["//evil.example", false], ["https://x.y", false], ["gifts", false]])(
    "%s → %s",
    (href, ok) => expect(isSitePath(href)).toBe(ok),
  );
});
