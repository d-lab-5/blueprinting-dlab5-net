import type { AppSyncResolverEvent } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";

import { PORTFOLIO_GROUP, claimsOf, keySession } from "../shared/claims";

/**
 * The management team decides which agent may open the portfolio graph
 * (ADR-0017). A grant sits on one API key, so it names the agent, ends when
 * the key expires or is revoked, and is checked on every call.
 *
 * Its own function, because it alone may write a grant.
 */

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.API_KEY_TABLE_NAME!;
const ACCESS = ["read", "write", "none"];

interface Args {
  keyId: string;
  access: string;
}

export const handler = async (event: AppSyncResolverEvent<Args>) => {
  const { groups } = claimsOf(event.identity);
  const session = keySession(event.identity);
  // A key never grants anything, whatever its own access is.
  if (session.isKey || session.unknown || !groups.includes(PORTFOLIO_GROUP)) {
    throw new Error("Only the management team, signed in, can grant access to the portfolio graph.");
  }

  const { keyId, access } = event.arguments;
  if (!ACCESS.includes(access)) throw new Error("access must be read, write or none.");

  const by = (event.identity as { claims?: { sub?: string } }).claims?.sub ?? "unknown";
  try {
    const { Attributes } = await ddb.send(
      new UpdateCommand({
        TableName: TABLE,
        Key: { keyId },
        // Taking a grant back keeps who did it and when.
        UpdateExpression: "SET portfolioAccess = :a, portfolioDecidedBy = :by, portfolioDecidedAt = :now",
        // An update would otherwise create the row it does not find.
        ConditionExpression: "attribute_exists(keyId) AND attribute_not_exists(revokedAt)",
        ExpressionAttributeValues: { ":a": access, ":by": by, ":now": new Date().toISOString() },
        ReturnValues: "ALL_NEW",
      })
    );
    console.log("[portfolioGrant]", JSON.stringify({ keyId, access, by }));
    return { keyId, name: Attributes?.name as string, access };
  } catch (err) {
    if ((err as { name?: string }).name === "ConditionalCheckFailedException") throw new Error("No such key.");
    console.error("[portfolioGrant]", err);
    throw new Error("Could not change the grant.");
  }
};
