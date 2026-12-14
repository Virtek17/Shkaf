# Backend agent instructions

## Start here

- Read `../docs/backend-decisions.md` and `../docs/backend-plan.md` before changes.
- This folder is an independent npm package inside the existing Git repository. Both packages share the root Git repository.
- Work on exactly one authorized checklist stage. The environment preparation is C01. Finishing C01 does not approve S01–S04, C02, database design or business API work.
- After checks, record evidence and stop for user review. Only the user can accept a stage. Do not proceed to another stage without explicit authorization.

## Toolchain and commands

Use Node.js 24 and npm. Run commands from `D:\Shkaf\Backend` or use `npm --prefix Backend ...` from the repository root.

```sh
npm ci
npm run start:dev
npm run check
npm run build
npm start
```

Install backend dependencies with `npm install` here, never with Expo CLI. Commit the lockfile only when the user authorizes a commit. No global Nest CLI is required.

## Boundaries

- `src/main.ts`: process entry, startup and shutdown.
- `src/config/`: server configuration and validation.
- `src/health/`: process liveness; it does not claim database readiness.
- Future business modules belong to `src/modules/<capability>/`, following the agreed plan. Create them only during their authorized stage.
- Do not import React Native, Expo, `Frontend/src/`, or its `@/` alias into the backend.
- Future controllers validate transport data; application scenarios coordinate work; domain rules do not depend on HTTP, Prisma or device/payment SDKs.
- Do not add Prisma schema, PostgreSQL containers, auth, payment or hardware operations during C01.
- Backend secrets belong in backend environment variables, never in `EXPO_PUBLIC_*`. `.env.example` contains placeholders only.

## Verification

- `npm run check` runs server typecheck, lint, compilation and Node tests. HTTP tests bind a temporary loopback port and close it afterward.
- After changing root configuration, also run `npm --prefix Frontend run check` from the repository root to protect the Expo app.
- For future database stages, use a dedicated test database for integration tests; never a production database.
- Describe skipped checks honestly. Do not mark the user's acceptance checkbox yourself.
