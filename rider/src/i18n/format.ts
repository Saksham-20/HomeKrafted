/**
 * `{name}` placeholders for the few strings that carry a number or a date.
 * Pure, and deliberately not part of `useT()`: the table stays a plain
 * key → text map, and a screen that needs a value fills it in where it is
 * used. An unknown placeholder is left as written rather than becoming
 * "undefined" on somebody's screen.
 */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole,
  );
}
