const fs = require("node:fs");
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const webState = path.resolve(__dirname, "../../src/state");
const lib = path.resolve(__dirname, "src/lib");
const webCode = [path.resolve(__dirname, "../../src"), path.resolve(__dirname, "../../convex")];
// Packages with a React peer are installed once per React version, so the web
// app's code would otherwise get its own copies; it must share the phone's.
const shared = /^(react|react-dom|convex|@legendapp\/state)(\/|$)/;

const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // The web app's replica (src/state) persists to IndexedDB and localStorage;
  // on the phone it persists to files instead.
  if (context.originModulePath.startsWith(webState) && moduleName === "./config")
    return { type: "sourceFile", filePath: path.join(lib, "legend-config.ts") };
  if (moduleName === "@legendapp/state/persist-plugins/local-storage")
    return { type: "sourceFile", filePath: path.join(lib, "legend-local-storage.ts") };

  const resolve = resolveRequest ?? context.resolveRequest;
  const fromWeb = shared.test(moduleName) && webCode.some((dir) => context.originModulePath.startsWith(dir));
  const resolution = resolve(fromWeb ? { ...context, originModulePath: path.join(__dirname, "package.json") } : context, moduleName, platform);
  // Legend ships CommonJS and ESM builds, and Metro picks one per import site:
  // app code got index.js while Legend's own sync and React modules got
  // index.mjs, leaving two separate cores and a replica that never synced.
  // Always use the ESM build so there is one.
  if (resolution.type === "sourceFile" && /\/@legendapp\/state\/.+\.js$/.test(resolution.filePath)) {
    const esm = resolution.filePath.replace(/\.js$/, ".mjs");
    if (fs.existsSync(esm)) return { ...resolution, filePath: esm };
  }
  // Automerge's browser build imports its wasm as an ES module, which Metro
  // can't; the base64 build (what Next.js and the desktop app use) inlines it.
  if (resolution.type === "sourceFile" && resolution.filePath.endsWith("/entrypoints/fullfat_bundler.js"))
    return { ...resolution, filePath: resolution.filePath.replace(/fullfat_bundler\.js$/, "fullfat_base64.js") };
  return resolution;
};

module.exports = config;
