# Contribution rules

Read `blueprint (9).md` before changing code or project configuration. Work one task ID at a time using a branch named `feat/PXX-SYY-short-slug`, `fix/PXX-SYY-short-slug`, or `chore/PXX-SYY-short-slug`.

Every task must have a logbook at `docs/logbook/PXX/SYY.md`, actual command output, exit codes, tests, diff summary, commit SHA, PR and reviewer. Never report an unrun test as passed. Stop at a failed gate and record the blocker.

The application is owner-only. Validate authorization and invariants server-side; never put renter PII, secrets, or tokens in logs, fixtures, issue bodies, or commits.
