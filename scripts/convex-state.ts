import * as Provider from "alchemy/Provider";
import { Resource } from "alchemy/Resource";
import { State, type PersistedState, type StateService } from "alchemy/State";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

// The previous provider stored the Convex hostname in name. Alchemy needs
// deploymentName before it can even plan an update against that same database.
// Translate reads only. The next deploy writes the full native attributes.
export function readDeployment(row: PersistedState | undefined): PersistedState | undefined {
  if (row?.kind === "action" || row?.resourceType !== "Convex.Deployment") return row;
  const attr = row.attr;
  if (!attr || "deploymentName" in attr || typeof attr["name"] !== "string") return row;
  return {
    ...row,
    attr: { ...attr, deploymentName: attr["name"], deletionProtection: attr["type"] === "prod" },
  };
}

export const withPreviousDeployments = <E, R>(store: Layer.Layer<State, E, R>) =>
  Layer.effect(
    State,
    Effect.gen(function* () {
      const open = yield* State;
      return Effect.map(
        open,
        (service): StateService => ({
          ...service,
          get: (request) => service.get(request).pipe(Effect.map(readDeployment)),
        }),
      );
    }),
  ).pipe(Layer.provide(store));

// The old Site resource owned no remote object. Keep its no-op delete until
// every stage with a ConvexHosting.Vite row has migrated or closed.
type PreviousSite = Resource<"ConvexHosting.Vite", {}, { url: string }>;
export const previousSite = Provider.succeed(Resource<PreviousSite>("ConvexHosting.Vite"), {
  read: ({ output }) => Effect.succeed(output),
  reconcile: () => Effect.die("The old Site resource cannot be created."),
  delete: () => Effect.void,
});
