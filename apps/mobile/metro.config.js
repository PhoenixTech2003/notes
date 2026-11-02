const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Automerge's browser build imports its wasm as an ES module, which Metro
// can't; the base64 build (what Next.js and the desktop app use) inlines it.
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolution = (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
  if (resolution.type === "sourceFile" && resolution.filePath.endsWith("/entrypoints/fullfat_bundler.js"))
    return { ...resolution, filePath: resolution.filePath.replace(/fullfat_bundler\.js$/, "fullfat_base64.js") };
  return resolution;
};

module.exports = config;
