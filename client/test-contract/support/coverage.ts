/**
 * Which of the client's exported functions the run actually called.
 *
 * The route scan (`routes.ts`) proves every *route* was reached with a 2xx; this
 * proves every *function* was — a function that builds its request wrongly
 * (the wrong verb, a query key spelled differently) can still reach a route by
 * another function's hand, and a function that exists only to reshape an
 * answer (`generateRiderPayouts`'s bare-array tolerance, `getRiderContactSettings`)
 * reaches no route of its own. `tracked` wraps a module in a `Proxy` that
 * records the name of every function called through it; the story calls the
 * API only through these wrappers.
 */
import type { AdminModuleName, ExportedFunction } from "./routes";

const called = new Set<string>();

export function tracked<T extends object>(module: AdminModuleName, exports: T): T {
  return new Proxy(exports, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== "function" || typeof property !== "string") return value;
      return (...args: unknown[]) => {
        called.add(`${module}.${property}`);
        return (value as (...a: unknown[]) => unknown)(...args);
      };
    },
  });
}

export function calledFunctions(): ReadonlySet<string> {
  return called;
}

/** The exported functions no call went through. Empty means every one was called. */
export function functionsNotCalled(exported: readonly ExportedFunction[]): string[] {
  return exported.map((f) => `${f.module}.${f.name}`).filter((name) => !called.has(name));
}
