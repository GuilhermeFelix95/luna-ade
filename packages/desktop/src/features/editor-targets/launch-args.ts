import type { EditorTargetLaunchInput } from "./target.js";

export function editorLocation(file: string, { line, column }: EditorTargetLaunchInput): string {
  if (!line) return file;
  return column ? `${file}:${line}:${column}` : `${file}:${line}`;
}

export function gotoArgs(input: EditorTargetLaunchInput): string[] {
  const { workspacePath, filePath, line } = input;
  if (!filePath) return [workspacePath];
  if (!line) return [workspacePath, filePath];
  return [workspacePath, "--goto", editorLocation(filePath, input)];
}
