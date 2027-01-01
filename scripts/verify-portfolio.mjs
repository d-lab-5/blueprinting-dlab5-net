#!/usr/bin/env node
/**
 * The portfolio graph against a real backend (ADR-0017).
 *
 *   npm run verify:portfolio
 *
 * Two claims that only a live call can prove: nobody gets in who should not,
 * and nothing invalid is stored, whoever sends it. Every wrong example of the
 * ontology is sent straight to the API, as a client that skips the site and
 * the MCP tools would.
 *
 * SANDBOX ONLY. It creates people and writes the portfolio graph, so it stops
 * unless the user pool is tagged as an Amplify sandbox and the graph is empty.
 * Needs AWS credentials as well as backend/amplify_outputs.json, and removes
 * what it made.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Amplify } from "aws-amplify";
import { fetchAuthSession, signIn, signOut } from "aws-amplify/auth";
import { cognitoUserPoolsTokenProvider } from "aws-amplify/auth/cognito";

const ROOT = new URL("..", import.meta.url).pathname;
const PY = process.env.BP_PYTHON ?? join(ROOT, ".venv/bin/python");
const fromBackend = createRequire(join(ROOT, "backend/package.json"));
const idp = fromBackend("@aws-sdk/client-cognito-identity-provider");
const s3sdk = fromBackend("@aws-sdk/client-s3");

const outputs = JSON.parse(readFileSync(join(ROOT, "backend/amplify_outputs.json"), "utf8"));
const region = outputs.auth.aws_region;
const UserPoolId = outputs.auth.user_pool_id;
const Bucket = outputs.storage.bucket_name;
const cognito = new idp.CognitoIdentityProviderClient({ region });
const s3 = new s3sdk.S3Client({ region });

const { UserPool } = await cognito.send(new idp.DescribeUserPoolCommand({ UserPoolId }));
if (UserPool.UserPoolTags?.["amplify:deployment-type"] !== "sandbox") {
  console.error("This backend is not a personal sandbox. Refusing to run.");
  process.exit(2);
}

let failures = 0;
const check = (ok, what, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${what}${!ok && detail ? ` - ${detail}` : ""}`);
  if (!ok) failures++;
};

Amplify.configure(outputs);
const mem = new Map();
cognitoUserPoolsTokenProvider.setKeyValueStorage({
  setItem: async (k, v) => void mem.set(k, v),
  getItem: async (k) => mem.get(k) ?? null,
  removeItem: async (k) => void mem.delete(k),
  clear: async () => void mem.clear(),
});

async function gql(token, query, variables = {}) {
  const r = await fetch(outputs.data.url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: token } : {}) },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  return j.errors?.length ? { error: j.errors.map((e) => e.message).join("; ") } : { data: Object.values(j.data)[0] };
}
const read = (token, agentKey) =>
  gql(token, `mutation R($agentKey: String) { requestPortfolioReadUrl(agentKey: $agentKey) { url etag exists } }`, { agentKey });
const save = (token, v) =>
  gql(token, `mutation S($turtle: String!, $etag: String, $expectAbsent: Boolean, $agentKey: String) {
    savePortfolio(turtle: $turtle, etag: $etag, expectAbsent: $expectAbsent, agentKey: $agentKey) { etag exists warnings } }`, v);
const grant = (token, keyId, access) =>
  gql(token, `mutation G($keyId: String!, $access: String!) { grantPortfolioAccess(keyId: $keyId, access: $access) { keyId name access } }`, { keyId, access });
const mint = async (token, scope) =>
  (await gql(token, `mutation K($name: String!, $scope: String) { createApiKey(name: $name, scope: $scope, days: 1) { keyId secret } }`,
    { name: `verify ${scope} agent`, scope })).data[0];

const DENIED = "There is no portfolio graph you can access.";
const denied = (r) => r.error === DENIED;

const stamp = Date.now().toString(36);
const people = {};
async function person(name, groups) {
  const Username = `${name}-${stamp}@example.com`;
  const password = `${randomBytes(18).toString("base64url")}aA1!`;
  await cognito.send(new idp.AdminCreateUserCommand({
    UserPoolId, Username, MessageAction: "SUPPRESS",
    UserAttributes: [{ Name: "email", Value: Username }, { Name: "email_verified", Value: "true" }],
  }));
  people[name] = { Username };
  await cognito.send(new idp.AdminSetUserPasswordCommand({ UserPoolId, Username, Password: password, Permanent: true }));
  for (const GroupName of groups) await cognito.send(new idp.AdminAddUserToGroupCommand({ UserPoolId, Username, GroupName }));
  await signIn({ username: Username, password });
  const session = await fetchAuthSession();
  Object.assign(people[name], { token: session.tokens.accessToken.toString(), credentials: session.credentials });
  await signOut();
  return people[name];
}

/** Signs in with an API key, the way an agent does. */
async function agent(username, secret, scope) {
  const ClientId = scope === "write" ? outputs.custom.apiKeyClientWriteId : outputs.custom.apiKeyClientReadId;
  const started = await cognito.send(new idp.InitiateAuthCommand({
    AuthFlow: "CUSTOM_AUTH", ClientId, AuthParameters: { USERNAME: username },
  }));
  const done = await cognito.send(new idp.RespondToAuthChallengeCommand({
    ChallengeName: "CUSTOM_CHALLENGE", ClientId, Session: started.Session,
    ChallengeResponses: { USERNAME: username, ANSWER: secret },
  }));
  return done.AuthenticationResult.AccessToken;
}

const objects = async () =>
  (await s3.send(new s3sdk.ListObjectVersionsCommand({ Bucket, Prefix: "portfolio/" })));
const work = mkdtempSync(join(tmpdir(), "portfolio-"));
const productGroup = `bp-verify-${stamp}`;
const slug = `verify-${stamp}`;
let started = false;

console.log("the portfolio graph (ADR-0017), in a sandbox\n");
try {
  const before = await objects();
  if (before.Versions?.length) throw new Error("the portfolio graph is not empty; not touching it");
  started = true;

  const good = readFileSync(join(ROOT, "ontology/operating-model/example/garden-network.ttl"), "utf8");
  const casesFile = join(work, "cases.json");
  execFileSync(PY, [join(ROOT, "scripts/verify-operating-model.py"), "--write-cases", casesFile]);
  const cases = JSON.parse(readFileSync(casesFile, "utf8"));

  await cognito.send(new idp.CreateGroupCommand({ UserPoolId, GroupName: productGroup }));
  const manager = await person("manager", ["portfolio-managers"]);
  const admin = await person("admin", ["bp-admins"]);
  const member = await person("member", [productGroup]);

  console.log("rules");
  const first = await read(manager.token);
  check(first.data?.exists === false, "a manager sees that there is no graph yet", first.error);
  const wrong = [];
  for (let i = 0; i < cases.length; i += 8) {
    await Promise.all(cases.slice(i, i + 8).map(async ({ turtle, refusedBecause }) => {
      const r = await save(manager.token, { turtle, expectAbsent: true });
      const missing = refusedBecause.filter((m) => !r.error?.includes(m));
      if (!r.error?.startsWith("Not saved:") || missing.length) wrong.push(`${refusedBecause[0]} -> ${r.error ?? "SAVED"}`);
    }));
  }
  check(!wrong.length, `all ${cases.length} wrong examples are refused, each with its reason`, wrong.join("\n        "));
  check(!(await objects()).Versions?.length, "and none of them reached the bucket");

  const saved = await save(manager.token, { turtle: good, expectAbsent: true });
  check(Boolean(saved.data?.etag), "the valid example is saved", saved.error);
  check(saved.data?.warnings?.length === 1, "with its one warning");
  const back = await read(manager.token);
  check((await (await fetch(back.data.url)).text()) === good, "and reads back byte for byte");
  const bad = await save(manager.token, { turtle: cases[0].turtle, etag: back.data.etag });
  check(Boolean(bad.error) && (await read(manager.token)).data.etag === back.data.etag, "a wrong graph cannot replace it");
  check(Boolean((await save(manager.token, { turtle: good })).error), "a save without an ETag is refused");
  const again = await save(manager.token, { turtle: `${good}\n# second\n`, etag: back.data.etag });
  check(Boolean(again.data?.etag), "a save with the current ETag works", again.error);
  const stale = await save(manager.token, { turtle: good, etag: back.data.etag });
  check(stale.error?.includes("changed since"), "a save with a stale ETag is refused", stale.error);
  const etag = again.data.etag;

  console.log("\npeople");
  check(Boolean((await read(null)).error), "someone who is not signed in is refused");
  check(denied(await read(member.token)), "a product member cannot read it");
  check(denied(await save(member.token, { turtle: good, etag })), "or save it");
  check(denied(await read(admin.token)), "a platform administrator cannot read it");
  check(denied(await save(admin.token, { turtle: good, etag })), "or save it");

  // An administrator writes Project rows, and a row names an S3 key.
  const row = await gql(admin.token, `mutation P($input: CreateProjectInput!) { createProject(input: $input) { slug } }`,
    { input: { slug, name: "Verification scratch", group: productGroup, ttlKey: "portfolio/operating-model.ttl", version: 0 } });
  check(Boolean(row.data), "(an administrator can point a product at the graph's key)", row.error);
  const around = await gql(admin.token, `mutation M($s: String!) { requestModelReadUrl(projectSlug: $s) { url exists } }`, { s: slug });
  check(Boolean(around.error), "but cannot read the graph through that product", JSON.stringify(around.data));
  const over = await gql(admin.token, `mutation M($s: String!, $t: String!, $e: String) { saveModel(projectSlug: $s, turtle: $t, etag: $e) { etag } }`, { s: slug, t: good, e: etag });
  check(Boolean(over.error), "or overwrite it");

  const asAdmin = new s3sdk.S3Client({ region, credentials: admin.credentials });
  const direct = (Key) => asAdmin.send(new s3sdk.GetObjectCommand({ Bucket, Key })).then(() => "read", (e) => e.name);
  const inProjects = await direct("projects/none");
  const inPortfolio = await direct("portfolio/operating-model.ttl");
  check(inPortfolio === "AccessDenied", "or fetch it from the bucket directly", inPortfolio);
  console.log(`        (the same credentials on projects/: ${inProjects})`);

  console.log("\nagents");
  const keys = { read: await mint(manager.token, "read"), write: await mint(manager.token, "write"), member: await mint(member.token, "read") };
  const tokens = {
    read: await agent(manager.Username, keys.read.secret, "read"),
    write: await agent(manager.Username, keys.write.secret, "write"),
    member: await agent(member.Username, keys.member.secret, "read"),
  };
  check(denied(await read(tokens.write)), "a manager's key does not open the graph");
  check(denied(await read(tokens.write, keys.write.secret)), "nor when it is presented, without a grant");
  check(Boolean((await grant(admin.token, keys.read.keyId, "read")).error), "an administrator cannot grant access");
  check(Boolean((await grant(member.token, keys.member.keyId, "read")).error), "a member cannot grant it to their own key");
  check(Boolean((await grant(tokens.write, keys.write.keyId, "write")).error), "a key cannot grant it to itself");
  check(Boolean((await grant(manager.token, "zzzzzzzz", "read")).error), "a key that does not exist cannot be granted access");

  const granted = await grant(manager.token, keys.read.keyId, "read");
  check(granted.data?.access === "read", "a manager can", granted.error);
  check((await read(tokens.read, keys.read.secret)).data?.exists === true, "the granted key can now read");
  check(denied(await read(tokens.read)), "but only when it is presented");
  check(denied(await read(tokens.write, keys.write.secret)), "and the other key still cannot");
  check(denied(await read(tokens.member, keys.read.secret)), "a granted key does not work for someone else");
  check(denied(await save(tokens.read, { turtle: good, etag, agentKey: keys.read.secret })), "a read grant cannot save");
  await grant(manager.token, keys.read.keyId, "write");
  const scope = await save(tokens.read, { turtle: good, etag, agentKey: keys.read.secret });
  check(scope.error?.includes("read-only"), "a write grant does not lift a read-only key", scope.error);

  await grant(manager.token, keys.write.keyId, "write");
  const byAgent = await save(tokens.write, { turtle: good, etag, agentKey: keys.write.secret });
  check(Boolean(byAgent.data?.etag), "a write key with a write grant can save", byAgent.error);
  const badAgent = await save(tokens.write, { turtle: cases[10].turtle, etag: byAgent.data?.etag, agentKey: keys.write.secret });
  check(badAgent.error?.startsWith("Not saved:"), "but not an invalid graph");
  await grant(manager.token, keys.write.keyId, "none");
  check(denied(await read(tokens.write, keys.write.secret)), "once the grant is taken back, the same session is refused at once");
  await gql(manager.token, `mutation V($k: String!) { revokeApiKey(keyId: $k) { keyId } }`, { k: keys.read.keyId });
  check(denied(await read(tokens.read, keys.read.secret)), "and so is a granted key that was revoked");
} catch (err) {
  check(false, "the run finished", err.stack);
} finally {
  rmSync(work, { recursive: true, force: true });
  if (started) {
    const clean = async (what, run) => { try { await run(); } catch (e) { console.log(`  LEFT BEHIND  ${what}: ${e.name}`); failures++; } };
    if (people.admin?.token) await clean("product row", () => gql(people.admin.token, `mutation D($i: DeleteProjectInput!) { deleteProject(input: $i) { slug } }`, { i: { slug } }));
    for (const { Username } of Object.values(people)) await clean("user", () => cognito.send(new idp.AdminDeleteUserCommand({ UserPoolId, Username })));
    await clean("group", () => cognito.send(new idp.DeleteGroupCommand({ UserPoolId, GroupName: productGroup })));
    const left = await objects();
    for (const { Key, VersionId } of [...(left.Versions ?? []), ...(left.DeleteMarkers ?? [])])
      await clean(Key, () => s3.send(new s3sdk.DeleteObjectCommand({ Bucket, Key, VersionId })));
  }
}
console.log(failures ? `\n${failures} check(s) failed` : "\nportfolio graph verified");
process.exit(failures ? 1 : 0);
