// Single namespace for temporary GitHub repos created by Luna tests.
// Bulk cleanup relies on this prefix being unmistakable — never reuse `luna-`
// (collides with real repos like `luna`, `luna-website`).
export const TEMP_GITHUB_REPO_PREFIX = "lunatmp-";

export function createTempGithubRepoName(category: string): string {
  const rand = Math.random().toString(16).slice(2, 8);
  return `${TEMP_GITHUB_REPO_PREFIX}${category}-${Date.now()}-${rand}`;
}
