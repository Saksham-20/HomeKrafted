/**
 * The small pure pieces R4 leans on: dial and document links, `{name}`
 * placeholders, and dates. Expected values are written out by hand.
 */
import { dialPhone, isHttpsUrl, openDocument, telUrl } from "@/platform/links";
import { fill } from "@/i18n/format";
import { formatDate } from "@/format";

describe("telUrl", () => {
  test("keeps a leading + and digits only", () => {
    expect(telUrl("+91 80 4718 2020")).toBe("tel:+918047182020");
    expect(telUrl("(0172) 400-1234")).toBe("tel:01724001234");
    expect(telUrl("112")).toBe("tel:112");
    expect(telUrl("  +91-98765-43210 ")).toBe("tel:+919876543210");
  });
});

describe("openDocument", () => {
  test("opens an https address and says so", async () => {
    const open = jest.fn(async () => undefined);
    await expect(openDocument("https://homekrafted.in/rider/terms", open)).resolves.toBe(true);
    expect(open).toHaveBeenCalledWith("https://homekrafted.in/rider/terms");
  });

  test("a phone that cannot open it answers false instead of throwing, so the address can be shown", async () => {
    const open = jest.fn(async () => {
      throw new Error("no handler");
    });
    await expect(openDocument("https://homekrafted.in/rider/terms", open)).resolves.toBe(false);
  });

  test("anything that is not an https link is never handed to the OS", async () => {
    const open = jest.fn(async () => undefined);
    for (const url of ["javascript:alert(1)", "http://homekrafted.in/rider/terms", "tel:112", "", "https://", "/rider/terms"]) {
      await expect(openDocument(url, open)).resolves.toBe(false);
    }
    expect(open).not.toHaveBeenCalled();
    expect(isHttpsUrl("https://homekrafted.in/x")).toBe(true);
  });
});

describe("dialPhone", () => {
  test("hands the dialler a tel: link and reports whether it took it", async () => {
    const open = jest.fn(async () => undefined);
    await expect(dialPhone("+91 98765 43210", open)).resolves.toBe(true);
    expect(open).toHaveBeenCalledWith("tel:+919876543210");
    await expect(dialPhone("112", async () => Promise.reject(new Error("nope")))).resolves.toBe(false);
  });
});

describe("fill", () => {
  test("replaces named placeholders and leaves an unknown one as written", () => {
    expect(fill("Call {phone}", { phone: "112" })).toBe("Call 112");
    expect(fill("Version {version} · in force from {date}", { version: "2026-09-25.1", date: "25 September 2026" })).toBe(
      "Version 2026-09-25.1 · in force from 25 September 2026",
    );
    expect(fill("Hello {name}", {})).toBe("Hello {name}");
    expect(fill("{n} of {n}", { n: 3 })).toBe("3 of 3");
  });
});

describe("formatDate", () => {
  test("a bare date is that calendar day whatever the zone; a timestamp is read as an instant", () => {
    expect(formatDate("2026-09-25")).toBe("25 September 2026");
    expect(formatDate("2026-01-01")).toBe("1 January 2026");
    expect(formatDate("2026-09-25T10:00:00.000Z")).toMatch(/^25 September 2026$/);
  });

  test("something that is not a date comes back as written, never 'Invalid Date'", () => {
    expect(formatDate("soon")).toBe("soon");
  });
});
