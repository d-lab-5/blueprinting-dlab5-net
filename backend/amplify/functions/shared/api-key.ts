import { createHash, timingSafeEqual } from "node:crypto";
import { GetCommand, type DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

/**
 * Is this API key genuine, this person's, and still good?
 *
 * One copy, used where a key signs in (verifyAuthChallengeResponse) and where
 * one is presented again to open the portfolio graph (portfolioStore), so the
 * two cannot come to different answers.
 *
 * The key looks like `bp_<keyId>_<secret>`. Only the keyId is used to find the
 * row; the secret is compared against a stored SHA-256, never against anything
 * reversible. Every failure gives the same answer, because distinguishing them
 * would let someone with a wrong key learn which part was wrong.
 */

const KEY = /^bp_([a-z0-9]{8})_([a-z0-9]{32})$/;

/**
 * Constant time, so the comparison does not leak how much of a hash matched.
 *
 * Both sides are fixed-length hex of a SHA-256, so the lengths always agree —
 * but the guard stays, because timingSafeEqual throws on a length mismatch and
 * a throw here would read as a server error rather than a rejection.
 */
function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

/** The key's row, or null if the key must not be honoured. */
export async function validKey(
  ddb: DynamoDBDocumentClient,
  table: string,
  presented: string,
  ownerSub: string | undefined
): Promise<Record<string, unknown> | null> {
  const match = KEY.exec(presented);
  if (!match) return null;
  const { Item } = await ddb.send(
    new GetCommand({ TableName: table, Key: { keyId: match[1] }, ConsistentRead: true })
  );
  if (!Item) return null;

  // The key must belong to the user being authenticated. Without this a valid
  // key would authenticate as anybody whose username was supplied.
  if (!ownerSub || Item.ownerSub !== ownerSub) return null;
  if (Item.revokedAt) return null;
  if (typeof Item.expiresAt === "string" && Date.parse(Item.expiresAt) < Date.now()) return null;

  const hash = createHash("sha256").update(presented).digest("hex");
  return sameHash(hash, String(Item.hash ?? "")) ? Item : null;
}
