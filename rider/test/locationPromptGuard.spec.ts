/**
 * Nothing in the app may raise a location permission prompt except through the disclosure.
 *
 * Google Play: the prominent disclosure "must appear before an app's location runtime permission"
 * (docs/RIDER-PLAY-LISTING.md §4.1). The app broke that twice — `useDuty.goOnline()` asked for
 * foreground location before any disclosure, and Account -> App permissions -> Fix asked for both
 * with none — and both broke the same way: a screen called a `request…Permission` function
 * directly. So the rule is held two ways:
 *
 *  - at runtime, the two functions that reach the OS refuse until the disclosure has been accepted
 *    (`test/locationDisclosure.spec.ts`);
 *  - here, structurally: those functions, and `requestLocationPermissions` (what Continue calls),
 *    may be named in exactly the files below, and no other code may reach the OS's prompt APIs or
 *    React Native's own `PermissionsAndroid`. A new screen that wants a location prompt has to
 *    route to the disclosure, and this spec is what tells whoever writes it so.
 *
 * It scans SOURCE with comments stripped — this repo quotes these identifiers in prose constantly,
 * and a scan that counts a comment as code fails open (CLAUDE.md, "Tests"). The stripper is a state
 * machine, not a regex, and the scan proves it can see code: it finds the definitions it polices.
 */
import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "..");

/**
 * Removes `//` and block comments, leaving strings and template literals intact (a `//` inside a
 * URL string is not a comment) and keeping newlines so offsets stay meaningful. Regex literals are
 * not modelled: none of the identifiers scanned for can hide in one, and the sanity checks below
 * would notice a file the stripper had misread.
 */
function stripComments(source: string): string {
  let out = "";
  let i = 0;
  const n = source.length;
  while (i < n) {
    const c = source[i];
    const next = source[i + 1];
    if (c === "/" && next === "/") {
      while (i < n && source[i] !== "\n") i++;
    } else if (c === "/" && next === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
    } else if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      out += c;
      i++;
      while (i < n && source[i] !== quote) {
        if (source[i] === "\\") {
          out += source[i];
          i++;
        }
        out += source[i] ?? "";
        i++;
      }
      out += quote;
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const FILES = ["src", "app"]
  .flatMap((dir) => sourceFiles(path.join(ROOT, dir)))
  .map((full) => ({ file: path.relative(ROOT, full).split(path.sep).join("/"), code: stripComments(fs.readFileSync(full, "utf8")) }));

function filesMatching(pattern: RegExp): string[] {
  return FILES.filter(({ code }) => pattern.test(code)).map(({ file }) => file);
}

const SERVICE = "src/location/service.ts";
const DISCLOSURE_SCREEN = "app/(app)/disclosure.tsx";

describe("the stripper", () => {
  test("removes line and block comments, keeps strings (a URL is not a comment) and keeps code after a comment", () => {
    const sample = [
      "const a = 1; // requestForegroundPermission()",
      "/* requestBackgroundPermission() */ const b = 2;",
      'const url = "https://example.test/requestForegroundPermission";',
      "const t = `//${x}`;",
      "/**",
      " * requestLocationPermissions",
      " */",
      "call();",
    ].join("\n");

    const stripped = stripComments(sample);

    expect(stripped).not.toMatch(/requestBackgroundPermission/);
    expect(stripped).not.toMatch(/requestLocationPermissions/);
    expect(stripped).toContain("const b = 2;");
    expect(stripped).toContain('"https://example.test/requestForegroundPermission"');
    expect(stripped).toContain("`//${x}`");
    expect(stripped).toContain("call();");
    expect(stripped.split("\n")).toHaveLength(sample.split("\n").length);
  });
});

describe("the scan can see the code it polices", () => {
  test("it reads the app's source, and finds both request functions defined in the location service", () => {
    expect(FILES.length).toBeGreaterThan(50);
    const service = FILES.find(({ file }) => file === SERVICE);
    expect(service?.code).toMatch(/export async function requestForegroundPermission\b/);
    expect(service?.code).toMatch(/export async function requestBackgroundPermission\b/);
    expect(service?.code).toMatch(/export async function requestLocationPermissions\b/);
  });
});

describe("only the location service reaches the OS's location prompts", () => {
  test("`requestForegroundPermissionsAsync`, `requestBackgroundPermissionsAsync` and any other `Location.request…` are called from src/location/service.ts and nowhere else", () => {
    const callers = filesMatching(/\bLocation\s*\.\s*request\w*|\brequest(?:Foreground|Background)PermissionsAsync\b/);

    expect(callers).toEqual([SERVICE]);
  });

  test("React Native's `PermissionsAndroid` — a second way to raise a location prompt — is not used at all", () => {
    expect(filesMatching(/\bPermissionsAndroid\b/)).toEqual([]);
  });
});

describe("only the location service names the two request functions", () => {
  test("`requestForegroundPermission` is named in src/location/service.ts and nowhere else — no screen, no hook, no re-export", () => {
    expect(filesMatching(/\brequestForegroundPermission\b/)).toEqual([SERVICE]);
  });

  test("`requestBackgroundPermission` likewise", () => {
    expect(filesMatching(/\brequestBackgroundPermission\b/)).toEqual([SERVICE]);
  });

  test("`requestLocationPermissions` — what the disclosure's Continue calls — is named in the service and in the disclosure screen only", () => {
    expect(filesMatching(/\brequestLocationPermissions\b/).sort()).toEqual([SERVICE, DISCLOSURE_SCREEN].sort());
  });
});

describe("the two orderings that make the disclosure come first", () => {
  test("each request function checks the acceptance BEFORE it calls the OS", () => {
    const service = FILES.find(({ file }) => file === SERVICE)!.code;

    for (const name of ["requestForegroundPermission", "requestBackgroundPermission"]) {
      const start = service.indexOf(`export async function ${name}(`);
      expect(start).toBeGreaterThan(-1);
      const end = service.indexOf("\nexport ", start + 1);
      const body = service.slice(start, end === -1 ? undefined : end);
      const gate = body.indexOf("hasAcceptedDisclosure");
      const os = body.search(/\bLocation\s*\.\s*request/);
      expect(gate).toBeGreaterThan(-1);
      expect(os).toBeGreaterThan(-1);
      expect(gate).toBeLessThan(os);
    }
  });

  test("the disclosure screen records the acceptance BEFORE it asks, and asks only through `requestLocationPermissions`", () => {
    const screen = FILES.find(({ file }) => file === DISCLOSURE_SCREEN)!.code;
    const record = screen.indexOf("recordDisclosureAccepted(");
    const ask = screen.indexOf("requestLocationPermissions(");

    expect(record).toBeGreaterThan(-1);
    expect(ask).toBeGreaterThan(-1);
    expect(record).toBeLessThan(ask);
  });

  test("going online never asks: useDuty reads the permissions and imports no request function", () => {
    const duty = FILES.find(({ file }) => file === "src/duty/useDuty.ts")!.code;

    expect(duty).toMatch(/getForegroundPermission/);
    expect(duty).not.toMatch(/\brequest\w*Permission/);
  });

  test("the permissions screen's location Fix routes to the disclosure and imports no request function", () => {
    const screen = FILES.find(({ file }) => file === "app/(app)/permissions.tsx")!.code;

    expect(screen).toMatch(/router\s*\.\s*push\(\s*["']\/disclosure["']\s*\)/);
    expect(screen).not.toMatch(/\brequest(?:Foreground|Background|Location)Permissions?\b/);
  });
});
