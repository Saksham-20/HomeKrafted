// `react-native` is Flow-typed source that Node cannot load. Two app files
// import it for `Linking` and `Share`; the contract run only reads their
// pure exports (`isHttpsUrl`, `telUrl`, `exportToText`), never the calls.
module.exports = {
  Linking: { openURL: async () => undefined },
  Share: { share: async () => ({ action: "sharedAction" }), dismissedAction: "dismissedAction" },
  Platform: { OS: "android" },
};
