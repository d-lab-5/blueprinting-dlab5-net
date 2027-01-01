import type { AppSyncResolverEvent } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { validKey } from "../shared/api-key";
import { PORTFOLIO_GROUP, claimsOf, keySession, requireWrite } from "../shared/claims";
import { Refused } from "../shared/product-access";
import { validatePortfolio } from "./validate";

/**
 * The portfolio graph: the outcome tree across all products (ADR-0017).
 *
 * Two things differ from modelStorageProxy. Access is the management team's
 * alone — bp-admins open every product, and not this. And the content is
 * checked before it is stored, so no client, agent or script can put an
 * invalid tree here.
 */

const KEY = "portfolio/operating-model.ttl";
const URL_TTL_SECONDS = 60;
const MAX_REASONS = 20;

const s3 = new S3Client({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const BUCKET = process.env.MODEL_BUCKET_NAME!;
const API_KEY_TABLE = process.env.API_KEY_TABLE_NAME!;

interface Args {
  turtle?: string;
  etag?: string;
  expectAbsent?: boolean;
  /** The caller's own API key, when the caller is an agent. */
  agentKey?: string;
}

export interface PortfolioAccessResult {
  url?: string;
  etag?: string;
  exists: boolean;
  warnings?: string[];
}

/**
 * A person needs the group. An agent needs a grant on the key it holds, looked
 * up on every call: a token lives for an hour, and a grant that was taken back
 * must stop working now.
 */
async function authorize(identity: unknown, agentKey: string | undefined, action: "read" | "write") {
  const denied = new Refused("There is no portfolio graph you can access.");
  const session = keySession(identity);
  // Nobody knows what this session is, so its groups may not have been
  // stripped. Reading is refused too, unlike for a product.
  if (session.unknown) throw denied;

  const { groups } = claimsOf(identity);
  if (!session.isKey) {
    if (!groups.includes(PORTFOLIO_GROUP)) throw denied;
    return;
  }

  const sub = (identity as { claims?: { sub?: string } }).claims?.sub;
  const key = agentKey ? await validKey(ddb, API_KEY_TABLE, agentKey, sub) : null;
  const access = key?.portfolioAccess;
  if (access !== "write" && !(access === "read" && action === "read")) throw denied;
}

const statusOf = (err: unknown) =>
  (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;

export const handler = async (event: AppSyncResolverEvent<Args>): Promise<PortfolioAccessResult> => {
  const { turtle, etag, expectAbsent, agentKey } = event.arguments;
  // Told apart by arguments: AppSync does not populate event.info.fieldName here.
  const action = typeof turtle === "string" ? "write" : "read";

  try {
    await authorize(event.identity, agentKey, action);

    if (typeof turtle !== "string") {
      let current: string | undefined;
      try {
        current = (await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: KEY }))).ETag;
      } catch (err) {
        if (statusOf(err) === 404) return { exists: false };
        throw err;
      }
      const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: KEY }), {
        expiresIn: URL_TTL_SECONDS,
      });
      return { url, etag: current, exists: true };
    }

    try {
      requireWrite(event.identity, "save the portfolio graph");
    } catch (err) {
      throw new Refused((err as Error).message);
    }
    if (!etag && !expectAbsent) {
      throw new Refused("either etag or expectAbsent is required; unconditional writes are refused");
    }

    const { violations, warnings } = await validatePortfolio(turtle);
    if (violations.length) {
      const more = violations.length - MAX_REASONS;
      throw new Refused(
        ["Not saved:", ...violations.slice(0, MAX_REASONS).map((v) => `- ${v}`), ...(more > 0 ? [`- and ${more} more`] : [])].join("\n")
      );
    }

    try {
      const put = await s3.send(
        new PutObjectCommand({
          Bucket: BUCKET,
          Key: KEY,
          Body: turtle,
          ContentType: "text/turtle",
          ...(expectAbsent ? { IfNoneMatch: "*" } : { IfMatch: etag }),
        })
      );
      return { etag: put.ETag, exists: true, warnings };
    } catch (err) {
      if ([404, 409, 412].includes(statusOf(err) ?? 0)) {
        throw new Refused("The portfolio graph changed since you loaded it. Reload and reapply your edits.");
      }
      throw err;
    }
  } catch (err) {
    if (err instanceof Refused) throw new Error(err.message);
    console.error("[portfolioStore]", err);
    throw new Error("Could not access the portfolio graph.");
  }
};
