import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export function shouldDeployLanding(event, latest) {
  if (!latest || latest.draft || latest.prerelease) return false;
  if (event.release) return event.release.id === latest.id;
  const run = event.workflow_run;
  return (
    run?.conclusion === "success" &&
    Date.parse(latest.published_at) >= Date.parse(run.run_started_at)
  );
}

async function main() {
  const event = JSON.parse(
    await readFile(process.env.GITHUB_EVENT_PATH, "utf8"),
  );
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const response = await fetch(
    `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/releases/latest`,
    { headers },
  );
  if (!response.ok)
    throw new Error(`Latest release lookup failed: ${response.status}`);
  const latest = await response.json();
  if (
    process.env.GITHUB_EVENT_NAME !== "workflow_dispatch" &&
    !shouldDeployLanding(event, latest)
  ) {
    console.log("No new stable release to deploy.");
    return;
  }
  if (!process.env.LANDING_DEPLOY_TOKEN)
    throw new Error("Missing LANDING_DEPLOY_TOKEN secret");
  const dispatch = await fetch(
    "https://api.github.com/repos/GuilhermeFelix95/luna-landingpage/actions/workflows/deploy.yml/dispatches",
    {
      method: "POST",
      headers: {
        ...headers,
        Authorization: `Bearer ${process.env.LANDING_DEPLOY_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "main" }),
    },
  );
  if (!dispatch.ok)
    throw new Error(`Landing dispatch failed: ${dispatch.status}`);
  console.log(`Landing deploy requested for ${latest.tag_name}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
