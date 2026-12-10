# Landing deploy

Update Luna landing runs after successful Desktop Release completion and checks for a stable publication during that run. Drafts, prereleases and runs without new stable publication are skipped. Manual publication of the latest stable release also triggers notification. workflow_dispatch retries the notification.

The workflow checks out trusted main, never upstream artifacts or source refs. Configure LANDING_DEPLOY_TOKEN in luna-ade: fine-grained token restricted to GuilhermeFelix95/luna-landingpage, Actions: write. Never reuse a developer session token. It dispatches deploy.yml on main; the landing resolves releases/latest and validates assets before deploying. Daily deploy remains as fallback.

Success means dispatch accepted; verify the downstream Deploy separately. Failure preserves the last successful site. Validate with node --test scripts/notify-landing.test.mjs and an end-to-end manual notification after merging and configuring the secret.
