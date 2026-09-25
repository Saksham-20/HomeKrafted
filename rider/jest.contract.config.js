// The contract run: the rider app's REAL `src/api/**` modules, driven from a
// Node process at a REAL API server. See `README.md` ("Contract test") and
// `scripts/contract-run.mjs`, which boots the server and sets the environment
// this reads. Run it with `npm run contract`.
//
// A separate config from `jest.config.js` because it is a different kind of
// test: no React Native preset (there is no device), a Node environment (there
// is a network), and one sequential story rather than isolated units.
module.exports = {
  testEnvironment: "node",
  rootDir: __dirname,
  // `*.contract.ts` is the server-facing story. `*.spec.ts` here are the
  // instruments' own tests (the shape validator, the route scanner); they
  // need no server, and the regular `npm test` picks them up too (they match
  // jest-expo's default `*.spec.ts`).
  testMatch: ["<rootDir>/test/contract/**/*.contract.ts", "<rootDir>/test/contract/**/*.spec.ts"],
  setupFiles: ["<rootDir>/test/contract/setup.js"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    // Only `platform/links.ts` and `account/shareExport.ts` touch it, for
    // `Linking` / `Share`; the contract run reads their pure exports.
    "^react-native$": "<rootDir>/test/contract/support/react-native-stub.js",
  },
  // TypeScript stripped and ES modules turned into CommonJS, and nothing else.
  // Deliberately NOT `babel.config.js` (babel-preset-expo): outside Metro it
  // rewrites `process.env.EXPO_PUBLIC_*` into an import of an ES module Node
  // cannot load, and the contract run needs no JSX, no Flow, no RN transforms.
  // Node 20 already runs the modern syntax the app is written in.
  transform: {
    "\\.[jt]sx?$": [
      "babel-jest",
      {
        configFile: false,
        babelrc: false,
        presets: ["@babel/preset-typescript"],
        plugins: ["@babel/plugin-transform-modules-commonjs"],
      },
    ],
  },
  transformIgnorePatterns: ["/node_modules/"],
  testTimeout: 120000,
  maxWorkers: 1,
  verbose: true,
};
