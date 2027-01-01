import type { VerifyAuthChallengeResponseTriggerHandler } from "aws-lambda";

import { validKey } from "../../functions/shared/api-key";
import { requestedScope } from "./keyClients";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

/**
 * Decides whether an API key is the right one for this user.
 *
 * Five things must hold, and the answer is the same when any of them fails:
 * the key exists, it belongs to the user being authenticated, it has not been
 * revoked, it has not expired, and its scope covers the app client it is being
 * presented on. Distinguishing them would let someone with a wrong key learn
 * which part was wrong.
 */

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.API_KEY_TABLE_NAME!;

export const handler: VerifyAuthChallengeResponseTriggerHandler = async (
  event
) => {
  event.response.answerCorrect = false;

  const answer = event.request.challengeAnswer ?? "";
  console.log(
    "[verifyAuthChallengeResponse]",
    JSON.stringify({
      client: event.callerContext?.clientId,
      answerLength: answer.length,
      shaped: /^bp_[a-z0-9]{8}_[a-z0-9]{32}$/.test(answer),
    })
  );
  const Item = await validKey(ddb, TABLE, answer, event.request.userAttributes?.sub);
  if (!Item) return event;

  // The scope is checked HERE, where the key is known — not by the caller, and
  // not later. preTokenGeneration writes the scope into the token from the app
  // client alone, so without this a read-only key presented on the write
  // client would be handed a write token. verify:api-keys caught exactly that.
  // No try/catch, deliberately: if the clients cannot be resolved this throws,
  // the Lambda fails, and Cognito denies. A verifier that cannot establish the
  // scope must not guess at it. preTokenGeneration fails the other way for the
  // opposite reason — its job is to restrict, so failing open leaves a browser
  // session untouched rather than locking everyone out.
  const asking = await requestedScope(event.userPoolId, event.callerContext?.clientId);
  if (asking === "write" && Item.scope !== "write") return event;

  event.response.answerCorrect = true;

  // Last used is written after the decision, and a failure to write it must
  // never fail the authentication — it is telemetry, not a control.
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLE,
        Key: { keyId: Item.keyId },
        UpdateExpression: "SET lastUsedAt = :now",
        ExpressionAttributeValues: { ":now": new Date().toISOString() },
      })
    );
  } catch (err) {
    console.warn("[verifyAuthChallengeResponse] lastUsedAt", err);
  }

  return event;
};
