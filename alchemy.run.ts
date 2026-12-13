// Stage `prod` is the production deployment of the Convex project of this
// repository. Any other stage, such as `pr-42` for a pull request, is a
// preview deployment named after the stage, which `alchemy destroy` deletes.
// Convex owns the project and deployment. Hosting builds the Vite client and publishes
// the assets and Convex functions as one version.
//
// The stack is named after the repository, `owner/name`. The state of every
// stage is in the Cloudflare account's state store (`alchemy-state-store`),
// read with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID, or a Cloudflare
// login on a laptop. Every run also needs the team token CONVEX_ACCESS_TOKEN,
// or a Convex CLI login (`npx convex login`) on a laptop; it mints the deploy
// keys itself.
import { execFileSync } from "node:child_process";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as GitHub from "@alchemy.run/github";
import * as Convex from "@samebase/alchemy-convex";
import * as Hosting from "@samebase/convex-hosting/alchemy";
import { withRunRecord } from "@samebase/alchemy-kit/run-record";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { initialAuthEnv } from "./scripts/ensure-convex-auth.ts";

/** The slug of the Convex project of this app, which predates the stack. */
const projectSlug = "score-four";

/** The GitHub repository, `owner/name`: GITHUB_REPOSITORY in Actions, else the origin remote. */
const repository =
  process.env["GITHUB_REPOSITORY"] ??
  /[:/]([^/:]+\/[^/]+?)(?:\.git)?$/.exec(
    execFileSync("git", ["remote", "get-url", "origin"], {
      encoding: "utf8",
    }).trim(),
  )?.[1];
if (repository === undefined) {
  throw new Error("Set GITHUB_REPOSITORY to owner/name: the origin remote names no repository.");
}

const credentials = Convex.fromConfig();
const accessToken = Effect.gen(function* () {
  const auth = yield* Convex.Credentials;
  return (yield* auth.accessToken).accessToken;
}).pipe(Effect.provide(credentials));

export default Alchemy.Stack(
  repository,
  {
    providers: Layer.mergeAll(
      GitHub.providers(),
      Convex.providers(credentials),
      Hosting.providers({ accessToken, initialEnv: initialAuthEnv }),
    ),
    state: withRunRecord(Cloudflare.state()),
  },
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack;
    // The stage `prod` owns the project, which holds the production data. With `slug`, the resource
    // never creates or renames a project, and it keeps the default removal policy, retain:
    // `alchemy destroy --stage prod` forgets the project, and Convex keeps it. A preview stage reads
    // the project from the state of `prod`.
    const project =
      stage === "prod"
        ? yield* Convex.Project("Project", { slug: projectSlug })
        : yield* Convex.Project.ref("Project", { stage: "prod" });
    const deployment =
      stage === "prod"
        ? yield* Convex.Deployment("Deployment", { project, type: "prod" })
        : yield* Convex.Deployment("Deployment", {
            project,
            type: "preview",
            name: stage,
          }).pipe(RemovalPolicy.destroy());

    const site = yield* Hosting.Vite("Site", {
      deployment: { deploymentName: deployment.name, url: deployment.url },
      htmlHandling: "none",
      notFoundHandling: "single-page-application",
    });

    const github = yield* GitHub.GitHubEnv;
    if (github?.pr) {
      // Retained: a closed pull request keeps the comment, as a record of what was deployed; the
      // preview's URL stops answering when the stage is destroyed.
      yield* GitHub.Comment("PreviewComment", {
        owner: github.owner,
        repository: github.repository,
        issueNumber: github.pr,
        body: Output.interpolate`Preview \`${stage}\`: ${site.url}`,
      }).pipe(RemovalPolicy.retain());
    }
    return { url: site.url };
  }),
);
