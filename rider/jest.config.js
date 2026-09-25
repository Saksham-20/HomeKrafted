// Rider does NOT compile `client/lib` (docs/RIDER-APP.md D2) — the shared-
// code contract in docs/APP.md §4-5 exists for catalogue/cart code a rider
// never touches, so there is no `@shared/*` alias and no parity resolver to
// mirror here. Just the app's own `@/*` -> `src/*`.
module.exports = {
  preset: "jest-expo",
  setupFiles: ["<rootDir>/test/setup.js"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  // jest-expo's transform key is `\.[jt]sx?$`, which does not match `.mjs`.
  // No dependency here ships an untranspiled `.mjs` today (we carry no icon
  // library), but the theme generator script is `.mjs` and its own spec
  // shells out to node rather than importing it, so this is currently
  // unused — kept for parity with `mobile/jest.config.js` in case a future
  // milestone adds one.
  transform: {
    "\\.mjs$": ["babel-jest", { configFile: require.resolve("./babel.config.js") }],
  },
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*))",
  ],
};
