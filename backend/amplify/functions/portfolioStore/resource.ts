import { defineFunction } from "@aws-amplify/backend";

/** See handler.ts and ADR-0017. In the data stack for the reason given in modelStorageProxy. */
export const portfolioStore = defineFunction({
  name: "portfolioStore",
  entry: "./handler.ts",
  timeoutSeconds: 30,
  memoryMB: 1024,
  resourceGroupName: "data",
});
