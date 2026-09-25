// The admin contract run: the client's REAL `lib/api/admin-*.ts` modules,
// driven from a Node process at a REAL API server. See
// `test-contract/README.md` and `scripts/contract-admin.mjs`, which boots the
// server and sets the environment this reads. Run it with
// `npm run contract:admin`.
//
// A separate config from `jest.config.js` because it is a different kind of
// test: one sequential story against a network server rather than isolated
// units, with the browser globals `http.ts` and `session.ts` need installed
// by `test-contract/setup.ts`.
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  rootDir: __dirname,
  roots: ["<rootDir>/test-contract"],
  // `*.contract.ts` is the server-facing story. `*.spec.ts` here are the
  // instruments' own tests (the shape validator, the route scanner, the browser
  // shims); they need no server, and the client's ordinary `npx jest` picks
  // them up too (`jest.config.js` lists this directory in `roots`).
  testMatch: ["<rootDir>/test-contract/**/*.contract.ts", "<rootDir>/test-contract/**/*.spec.ts"],
  setupFiles: ["<rootDir>/test-contract/setup.ts"],
  // Mirrors tsconfig's `@/*` -> `./*`, exactly as the ordinary config does, so
  // the story imports the modules the app imports.
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
  },
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        tsconfig: {
          // Same overrides as `jest.config.js`: the app's tsconfig is
          // `module: esnext` for the bundler and Jest needs CommonJS.
          module: "commonjs",
          moduleResolution: "node",
          jsx: "react-jsx",
          esModuleInterop: true,
          strict: true,
          target: "ES2021",
        },
      },
    ],
  },
  testTimeout: 120000,
  maxWorkers: 1,
  verbose: true,
};
