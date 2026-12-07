# Luna desktop renderer

This Expo project provides the React Native Web renderer embedded by Luna Desktop's Electron shell. It is configured for web bundling only; the generated `dist/` output is consumed by Electron and is not deployed as a standalone browser app.

Run the desktop development flow from the repository root with `npm run dev:win:desktop` on Windows or `npm run dev:desktop` on macOS/Linux. Build the renderer as part of `npm run build:desktop`.
