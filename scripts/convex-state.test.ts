import type { CreatedResourceState } from "alchemy/State";
import { describe, expect, it } from "vite-plus/test";
import { readDeployment } from "./convex-state.ts";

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
