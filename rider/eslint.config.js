const expoConfig = require("eslint-config-expo/flat");

module.exports = [
  ...expoConfig,
  { ignores: ["dist/*", ".expo/*", "ios/*", "android/*"] },
  {
    // Build and test tooling runs on node, not on the device.
    files: ["*.config.js", "test/**/*.js", "scripts/**/*.mjs"],
    languageOptions: {
      globals: { __dirname: "readonly", module: "writable", require: "readonly", jest: "readonly", Buffer: "readonly" },
    },
  },
];
