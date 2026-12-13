import { execFileSync } from "node:child_process";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Convex from "@alchemy.run/convex";
import * as GitHub from "@alchemy.run/github";
import * as Hosting from "@samebase/convex-hosting/alchemy";
import { withRunRecord } from "@samebase/alchemy-kit/run-record";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { withPreviousDeployments } from "./scripts/convex-state.ts";
import { initialAuthEnv } from "./scripts/ensure-convex-auth.ts";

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

export default Alchemy.Stack(
  repository,
  {
    providers: Layer.mergeAll(
      GitHub.providers(),
      Convex.providers(),
      Hosting.providers({ initialEnv: initialAuthEnv }),
    ),
    state: withRunRecord(withPreviousDeployments(Cloudflare.state())),
  },
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack;
    // Only production owns the shared project. Each PR gets its own stage-named preview.
    const project =
      stage === "prod"
        ? yield* Convex.Project("Project", { name: "score-four", slug: "score-four" })
        : yield* Convex.Project.ref("Project", { stage: "prod" });
    const deployment = yield* Convex.Deployment("Deployment", {
      project,
      type: stage === "prod" ? "prod" : "preview",
    }).pipe(RemovalPolicy.retain(stage === "prod"));

    const site = yield* Hosting.Vite("Site", {
      deployment,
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
