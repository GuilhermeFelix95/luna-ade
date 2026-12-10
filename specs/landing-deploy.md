# Landing deploy

Update Luna landing runs after successful Desktop Release completion and checks for a stable publication during that run. Drafts, prereleases and runs without new stable publication are skipped. Manual publication of the latest stable release also triggers notification. workflow_dispatch retries the notification.

The workflow checks out trusted main, never upstream artifacts or source refs. Configure LANDING_DEPLOY_TOKEN in luna-ade: fine-grained token restricted to GuilhermeFelix95/luna-landingpage, Actions: write. Never reuse a developer session token. It dispatches deploy.yml on main; the landing resolves releases/latest and validates assets before deploying. Daily deploy remains as fallback.

Success means dispatch accepted; verify the downstream Deploy separately. Failure preserves the last successful site. Validate with node --test scripts/notify-landing.test.mjs and an end-to-end manual notification after merging and configuring the secret.

Configuration verified on 2026-12-10 UTC: LANDING_DEPLOY_TOKEN is stored in luna-ade. Token luna-landing-release-deploy is restricted to luna-landingpage, Actions read/write and required Metadata read-only; expires 2027-03-09. A direct workflow dispatch using this token returned HTTP 204 and downstream Deploy run 48449990382 succeeded. Automatic event validation remains pending merge. Renew the token and replace the secret before expiration; the daily fallback does not depend on this token.
