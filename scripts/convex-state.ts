import * as Provider from "alchemy/Provider";
import { Resource } from "alchemy/Resource";
import { State, type PersistedState, type StateService } from "alchemy/State";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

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

// Only previews created before AuthKeys have a Site or Backend without
// the key resource. Read resource names, never the deployment's secrets.
// Remove this migration once the old previews close.
export const hasExistingAuth = Effect.fn(function* (stack: string, stage: string) {
  if (stage === "prod") return true;
  const state = yield* Effect.serviceOption(State);
  if (Option.isNone(state))
    return yield* Effect.die("Cannot check preview signing key ownership without Alchemy state.");
  const store = yield* state.value;
  const names = yield* store.list({ stack, stage }).pipe(Effect.orDie);
  if (names.includes("AuthKeys")) return false;
  if (names.includes("Site")) return true;
  if (!names.includes("Backend")) return false;
  const backend = yield* store.get({ stack, stage, fqn: "Backend" }).pipe(Effect.orDie);
  if (
    backend?.kind !== "action" &&
    backend?.resourceType === "Convex.Functions" &&
    Array.isArray(backend.attr?.["envNames"]) &&
    backend.attr["envNames"].length === 0
  )
    return true;
  return yield* Effect.die(
    "Backend has no AuthKeys resource. Check signing key ownership before deploying.",
  );
});
