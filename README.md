# Score Four

Score Four is a wooden 3D board game for two players. Play on one device or share a room for real-time online play. It was built with Codex and Samebase.

[Watch the complete build on YouTube](https://youtu.be/UfxE8rvprqc).

The app includes guest authentication, real-time game state, room sharing, and deployment through
providers owned by the developer.

For the complete provider setup, use the
[Samebase do-it-yourself guide](https://samebase.com/docs/do-it-yourself). This README covers work
inside the repository.

## Stack

- React 19 and TanStack Start in SPA mode
- Convex for the real-time backend, database, and guest authentication
- Three.js for the wooden board, lighting, and camera controls
- [convex-hosting](https://github.com/samebase/convex-hosting) for delivery from the Convex
  deployment, with Cloudflare's rules for the files
- shadcn/ui primitives for the user interface
- Vite+ for development, formatting, linting, tests, and builds
- Node.js 24 for application and automation code

Guests can sign in without an external identity provider, create or join a room, and play together
with real-time updates.

The board also has HTML peg controls and a compact map, so keyboard users and browser agents can read every stack and make moves. See [the renderer and accessibility notes](./docs/3d-board.md).

## Local development

Install [Vite+](https://viteplus.dev/guide/) and use the Node.js version in `.node-version`.

```sh
vp install
vp run dev
```

The development command starts Convex and TanStack Start together. It also creates missing Convex
Auth JWT keys in the development deployment. Convex writes `VITE_CONVEX_URL` to `.env.local`; do
not set it manually.

For an isolated local agent or worktree backend, use:

```sh
vp run dev:worktree
```

The core workflow runs on macOS, Linux, and Windows. See
[`docs/local-setup.md`](./docs/local-setup.md) for the local Convex setup and troubleshooting steps.

## Checks and builds

| Command             | Purpose                                                        |
| ------------------- | -------------------------------------------------------------- |
| `vp run check`      | Format, lint, type-check, test, and verify generated redirects |
| `vp run build`      | Run the check, then build the site into `dist/client`          |
| `vp run deploy:dev` | Build and deploy to your development deployment                |

## Deployment

GitHub Actions runs the [Alchemy](https://alchemy.run) stack in `alchemy.run.ts` through
`.github/workflows/alchemy.yml`.

- A push to `main` deploys the stage `prod`, the production deployment `insightful-crow-151`, which
  serves https://score-four.tsx.md through `Convex.CustomDomain`. The two DNS records on tsx.md
  are set by hand: a CNAME to `convex.domains`, and the TXT `_convex_domains.score-four.tsx.md`
  with the deployment's name. The deployment's own address still works.
- A pull request from this repository deploys the stage `pr-<number>`, a Convex preview with that
  name, and comments its URL on the pull request. Closing the pull request destroys the stage and
  deletes the preview.

`@alchemy.run/convex` manages the project and deployments. Production owns the shared
project. A preview reads that project from production state and creates its own deployment.
The stack passes the project root and managed variables to `Convex.Functions("Backend", …)`.
New previews get a stage-specific RSA signing pair from `Alchemy.KeyPair`. Alchemy stores the pair
in encrypted state and supplies `JWT_PRIVATE_KEY` and `JWKS` through `env`. Production and older
previews keep their existing keys in Convex. The migration detects older previews from their saved
resources.

`ConvexHosting.withVite()` adds the resource `BackendSite`, which builds the frontend and uploads
assets to the Hosting component. The functions import the file that it makes, so Alchemy orders
the two. `Convex.Functions` bundles and deploys the code. The stack lists `ConvexHosting.providers()`.

At request time, the component mounted in `convex/convex.config.ts` stores the files and
`routeAll` in `convex/http.ts` serves the selected version. A fresh deployment needs a push
to install the component and a second push to serve the uploaded site. Updates push once.
A deploy from a clean checkout, such as a CI run, always builds and pushes. With the build of
the same sources on disk, an unchanged site skips both.

For deployments created by the previous provider, `scripts/convex-state.ts` reads the saved
`name` as `deploymentName`. This lets Alchemy find the same database. A successful deployment
writes the native attributes. The temporary provider for the old Site resource lets Alchemy
forget its state entry without touching the component or its files. Remove each migration
once all stages with its old state have migrated or closed.

The app pins the package built by [Convex Hosting #145](https://github.com/samebase/convex-hosting/pull/145)
at `328e1f8`.
The stack pins `alchemy`, `@alchemy.run/convex` and `@alchemy.run/node-utils` to a build of
[Alchemy main at `edbddb6`](https://github.com/alchemy-run/alchemy/commit/edbddb6f3f5dcc3bb53d83099754279e8fed25b4).
Hosting and the provider share [Distilled #2803](https://github.com/alchemy-run/distilled/pull/2803) for
the Convex API. The production and preview paths run without a shell build command.
Only local development uses the Convex Hosting CLI and `scripts/ensure-convex-auth.ts`.

Alchemy preview builds expire. Switch to npm once it includes #4244.
The Alchemy preview needs its matching `@alchemy.run/node-utils` for the `trust` export.
The Cloudflare and GitHub providers on beta.88 still import `storedValueText`, so
`patches/alchemy.patch` exports `reveal` under that name. Remove the patch and the
node-utils overrides when the providers and core use the same release.

Run `vp run build` before deploying. CI runs this check separately. A plain `convex deploy`
does not upload the site.

The state of every stage is in the Cloudflare account's state store (`alchemy-state-store`), under
the stack name `nicu-chiciuc/score-four`. Every run needs the repository secrets
`CONVEX_ACCESS_TOKEN`, a team access token, and `CLOUDFLARE_API_TOKEN`, and the repository variable
`CLOUDFLARE_ACCOUNT_ID`.

## Important files

- `package.json` defines the supported development, check, build, and deploy commands.
- `vite.config.ts` defines the TanStack Start SPA and prerender behavior.
- `alchemy.run.ts` defines the production and preview deployments.
- `ConvexHosting.withVite` on `Backend` sets the static file and SPA fallback rules.
- `convex/` contains the backend, schema, authentication, and generated Convex bindings.
- `src/` contains the React application and routes.

## Generated and managed files

- `src/routeTree.gen.ts` is generated by TanStack Router.
- `convex/_generated/api.*`, `dataModel.d.ts`, and `server.*` are generated by Convex.
- `convex/_generated/ai/`, `.agents/skills/`, `skills-lock.json`, and the marked Convex sections in
  `AGENTS.md` and `CLAUDE.md` are managed by `npx convex ai-files install`.
- The marked Vite+ section in `AGENTS.md` is managed by `vp config`.
- `scripts/generate-cloudflare-redirects.ts` owns only the marked generated block in
  `public/_redirects`. Custom redirect rules can stay outside that block.

Do not hand-edit generated files when their source tool can update them.
When a Convex AI-file update changes the installed source snapshot, confirm its distribution license
and update `THIRD_PARTY_NOTICES.md` when its third-party material changes.

## License

Licensed under the [Apache License 2.0](./LICENSE). See
[`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) for included third-party material.
