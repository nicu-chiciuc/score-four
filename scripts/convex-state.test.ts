import { type CreatedResourceState, inMemoryState } from "alchemy/State";
import * as Effect from "effect/Effect";
import { describe, expect, it } from "vite-plus/test";
import { hasExistingAuth, readDeployment } from "./convex-state.ts";

const preview: CreatedResourceState = {
  status: "created",
  resourceType: "Convex.Deployment",
  namespace: undefined,
  fqn: "Deployment",
  logicalId: "Deployment",
  instanceId: "existing",
  providerVersion: 0,
  downstream: ["Site"],
  bindings: [],
  props: { type: "preview", name: "pr-29" },
  attr: { name: "test-otter-123", type: "preview", url: "https://test-otter-123.convex.cloud" },
};

describe("Convex deployment migration", () => {
  it("resolves the physical deployment name, leaving the stored preview untouched", () => {
    const migrated = readDeployment(preview);
    expect(migrated).toEqual({
      ...preview,
      attr: { ...preview.attr, deploymentName: "test-otter-123", deletionProtection: false },
    });
    expect(preview.attr).not.toHaveProperty("deploymentName");
    expect(readDeployment(migrated)).toBe(migrated);
  });

  it("protects an existing production deployment", () => {
    const prod = {
      ...preview,
      status: "updated" as const,
      attr: { name: "prod-fox-765", type: "prod" },
    };
    expect(readDeployment(prod)).toMatchObject({
      attr: { deploymentName: "prod-fox-765", deletionProtection: true },
    });
  });

  it("leaves other resources and new stages alone", () => {
    const project = { ...preview, resourceType: "Convex.Project" };
    expect(readDeployment(project)).toBe(project);
    expect(readDeployment(undefined)).toBeUndefined();
  });
});

describe("signing key ownership", () => {
  const existing = (resources: Record<string, CreatedResourceState>) =>
    Effect.runPromise(
      hasExistingAuth("game", "preview").pipe(
        Effect.provide(inMemoryState({ game: { preview: resources } })),
      ),
    );
  const backend = { ...preview, resourceType: "Convex.Functions", attr: { envNames: [] } };
  it("keeps production and older previews outside key management", async () => {
    expect(await Effect.runPromise(hasExistingAuth("game", "prod"))).toBe(true);
    expect(await existing({ Site: { ...preview, resourceType: "ConvexHosting.Vite" } })).toBe(true);
    expect(await existing({ Backend: backend })).toBe(true);
  });
  it("declares the same key resource on new previews and updates", async () => {
    expect(await existing({})).toBe(false);
    expect(
      await existing({
        Backend: backend,
        AuthKeys: { ...preview, resourceType: "Alchemy.KeyPair" },
      }),
    ).toBe(false);
  });
  it("stops if the key resource disappeared while Backend still owns variables", async () => {
    await expect(
      existing({ Backend: { ...backend, attr: { envNames: ["JWT_PRIVATE_KEY", "JWKS"] } } }),
    ).rejects.toThrow("no AuthKeys");
  });
});
