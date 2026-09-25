/**
 * A comment that says "this is pinned in `test/x.spec.tsx`" is a promise to
 * the next reader about where a rule is checked. When the named file does not
 * exist the promise reads as "nothing checks this", which is worse than no
 * comment: `useKeepRiderMeFresh` pointed at a `test/keepMeFresh.spec.tsx` that
 * was never written (its timing is pinned in `test/home.spec.tsx`), and
 * `support/categories` named `support.spec.ts` for a file that is
 * `support.spec.tsx`.
 *
 * So every `test/<name>.spec.ts(x)` citation in the app's own source (`src/`,
 * `app/`) has to be a file that exists. Comments are NOT stripped, on purpose:
 * a citation lives in a comment. The scan also proves it can see one — a
 * scan that finds nothing reports success (CLAUDE.md, "Tests").
 */
import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "..");
const SCANNED_DIRS = ["src", "app"];

// `test/` followed by a path ending in `.spec.ts` or `.spec.tsx`.
const CITATION = /\btest\/[\w./-]+?\.spec\.tsx?\b/g;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function citations(): { file: string; cited: string }[] {
  return SCANNED_DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir))).flatMap((file) =>
    (fs.readFileSync(file, "utf8").match(CITATION) ?? []).map((cited) => ({ file: path.relative(ROOT, file), cited })),
  );
}

describe("a comment that cites a spec cites one that exists", () => {
  test("the pattern sees a citation, the extension and all (so the scan cannot pass by finding nothing)", () => {
    const sample = 'Hand-checked in `test/keepMeFresh.spec.tsx`, and see test/moneyApi.spec.ts and test/contract/shape.spec.ts.';
    expect(sample.match(CITATION)).toEqual(["test/keepMeFresh.spec.tsx", "test/moneyApi.spec.ts", "test/contract/shape.spec.ts"]);
  });

  test("the source really does cite specs (the two directories are read)", () => {
    expect(citations().length).toBeGreaterThan(0);
  });

  test("every cited spec file exists under rider/test/", () => {
    const missing = citations()
      .filter(({ cited }) => !fs.existsSync(path.join(ROOT, cited)))
      .map(({ file, cited }) => `${file} cites ${cited}`);

    expect(missing).toEqual([]);
  });
});
