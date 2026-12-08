import path from "node:path";

export interface WindowIconCandidateOptions {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  resourcesPath: string;
  assetsDir: string;
}

// Dev builds use icon-dev.* (red, DEV tag) so they are told apart from the installed app.
// Packaged builds never read icon-dev.*.
export function getWindowIconCandidates(options: WindowIconCandidateOptions): string[] {
  const { isPackaged, platform, resourcesPath, assetsDir } = options;
  if (isPackaged) {
    if (platform === "win32") {
      return [path.join(resourcesPath, "icon.ico"), path.join(resourcesPath, "icon.png")];
    }
    return [path.join(resourcesPath, "icon.png")];
  }
  if (platform === "win32") {
    return [
      path.join(assetsDir, "icon-dev.ico"),
      path.join(assetsDir, "icon-dev.png"),
      path.join(assetsDir, "icon.ico"),
      path.join(assetsDir, "icon.png"),
    ];
  }
  return [path.join(assetsDir, "icon-dev.png"), path.join(assetsDir, "icon.png")];
}
