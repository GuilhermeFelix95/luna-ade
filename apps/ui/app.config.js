const pkg = require("./package.json");

export default {
  expo: {
    name: "Luna",
    slug: "luna-desktop-renderer",
    version: pkg.version,
    platforms: ["web"],
    icon: "./assets/images/icon.png",
    userInterfaceStyle: "automatic",
    web: {
      output: "single",
      favicon: "./assets/images/favicon.png",
    },
    plugins: [["expo-router", { asyncRoutes: { web: true } }]],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
      autolinkingModuleResolution: true,
    },
    extra: {
      diagnosticRevision: process.env.LUNA_DIAGNOSTIC_REVISION,
      diagnosticBuildTime: process.env.LUNA_DIAGNOSTIC_BUILD_TIME,
      router: {},
    },
  },
};
