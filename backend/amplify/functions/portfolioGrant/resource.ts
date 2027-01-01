import { defineFunction } from "@aws-amplify/backend";

/** See handler.ts and ADR-0017. In the data stack for the reason given in modelStorageProxy. */
export const portfolioGrant = defineFunction({
  name: "portfolioGrant",
  entry: "./handler.ts",
  timeoutSeconds: 30,
  memoryMB: 256,
  resourceGroupName: "data",
});
