# Soena Management

Owner-only rental business management for Android-first operations.

The authoritative product and delivery contract is [`blueprint (9).md`](./blueprint%20%289%29.md). The project is currently at the blocking compatibility verification step (`P01-S00`); no application dependency install is considered valid until the toolchain gate passes.

## Current status

- Blueprint: v3.1-draft, 15 December 2026.
- Release track: MVP, starting at Phase 01.
- Local toolchain: verified with Node 22.24.0, JDK 17.0.21, Android SDK 37.0 and an online API 35 AVD.
- GitHub tracking: milestones and issues are bootstrapped from the blueprint by `tools/github_bootstrap.mjs` (the Python reference implementation is retained for environments that provide the required interpreter).

## Guardrails

- Do not use `--force`, `--legacy-peer-deps`, fake CI/CD evidence, or real renter PII.
- Keep task IDs (`PXX-SYY`) immutable and close a task only with actual evidence.
- Keep secrets out of source, issue bodies, and logbooks.

## Local verification

```text
pnpm install --frozen-lockfile
pnpm exec expo install --check
pnpm exec expo-doctor --verbose
pnpm typecheck
pnpm lint
```

The Android SDK is user-local under `C:\Users\USER DK\Android\Sdk`; the AVD is stored on `D:\Android\avd` because the system drive does not have enough free space for emulator userdata. Native/web smoke evidence is tracked separately and must not be inferred from these checks.
