import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldDeployLanding } from "./notify-landing.mjs";
const latest = {
  id: 42,
  draft: false,
  prerelease: false,
  published_at: "2026-12-09T18:00:00Z",
};
const run = {
  workflow_run: {
    conclusion: "success",
    run_started_at: "2026-12-09T17:00:00Z",
  },
};
test("notify when a successful desktop workflow published a stable release", () => {
  assert.equal(shouldDeployLanding(run, latest), true);
});
test("skip failure, draft, prerelease and no new stable publication", () => {
  assert.equal(
    shouldDeployLanding(
      { workflow_run: { ...run.workflow_run, conclusion: "failure" } },
      latest,
    ),
    false,
  );
  assert.equal(shouldDeployLanding(run, { ...latest, draft: true }), false);
  assert.equal(
    shouldDeployLanding(run, { ...latest, prerelease: true }),
    false,
  );
  assert.equal(
    shouldDeployLanding(run, {
      ...latest,
      published_at: "2026-12-08T18:00:00Z",
    }),
    false,
  );
});
test("manual publication must be the latest stable release", () => {
  assert.equal(shouldDeployLanding({ release: { id: 42 } }, latest), true);
  assert.equal(shouldDeployLanding({ release: { id: 41 } }, latest), false);
});
