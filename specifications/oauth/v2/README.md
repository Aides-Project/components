# OAuth service profiles v2

A signed action table can authorize several operations on one service. The
[connector](../../../conformance/oauth/v2/connector.json) declares typed
inputs, outputs, effects and callers. A separately reviewed
[profile](../../../conformance/oauth/v2/payload.json) limits what the host
can send and return. Keep the snapshot, source record, client registration
and all secrets outside the ZIP. A component cannot register a client.

## Choose the protocol

| Service | Connector profile ID | Authority |
| --- | --- | --- |
| Existing [v1 View read](../v1/README.md) | `oauth.ID` | One fixed GET in a v1 profile, including one retained in a v2 snapshot |
| Standard action table | `oauth.v2.ID` | Signed HTTP actions as defined below |
| Native action table | Bare `ID` | Signed native actions and a matching compiled host adapter |
| Other [dedicated services](../v1/README.md#dedicated-services) | Exact host profile | Separate registration and host checks. A standard table cannot enable those routes. |

Keep manifest schema and host execution at **1**. Both kinds of action
table require stable `minAidesVersion` 0.8.3 or later and
`ecosystemServices: 2` alongside the executable capabilities on client and
server. Unsupported peers must request an upgrade. Never retry with a
legacy read, a different connector, an API key or a generic network step.

For new packages use the [current manifest](../../../conformance/oauth/v2/current/component.json)
and set `minAidesVersion` to at least 0.8.6 for
[the new directory](../../v1/README.md#connector-paths). Keep the
[legacy manifest](../../../conformance/oauth/v2/component.json) for
compatibility checks at the original protocol minimum.

Keep [grouped sources](../../v1/README.md#grouped-sources) outside these
tables. Both public-client versions enforce the
[common exclusions](../v1/README.md#dedicated-services). For example, a
table named `ga4` or `ga4agent` fails with any issuer. A different name
with `https://api.atlassian.com` as issuer or API origin also fails.
A dedicated adapter can use its own reviewed account flow without
authorizing either `oauth.ID` or `oauth.v2.ID`.

## Standard connector

Apply the [reference schema](../../../schemas/oauth/v2/reference.json)
together with the [host contract](../../v1/README.md#host-v1-operations).
The service ID starts with a lowercase ASCII letter and uses at most 55
lowercase letters, digits and hyphens. Check the additional reserved IDs,
origins and normalized field names with the
[shared validator](../../../sdk/testing/oauth.mts).

* Use the same ID for the manifest connector entry, its only connection
  and each operation connection. Supply only the registered API origin
  and ID on the connection. Declare one resource
  `{"id":"service","type":"resource"}`. Bind exactly the service ID.
* Use 1–32 unique operation IDs on that one profile. Each operation
  requires `resources: ["service"]`, the action and `outbound` as its only
  effects, and a nonempty subset of approved callers. Use host execution
  version 1, capability `service` and a profile containing only `id`.
* Close every input, output and row object. Include only `type`,
  `properties`, `required` and `additionalProperties: false`. Limit each to
  32 properties. Only inputs may have zero properties. Use strings,
  booleans, numbers or integers. A collection read returns a single array
  of flat rows and optionally a next cursor.
* Match every operation, input key and projected field against the table.
  Place no URL templates, headers, scope lists, purpose grants or verification
  overrides on the operation. A package may expose fewer actions or callers.

| Action | Signed method | Possible callers |
| --- | --- | --- |
| read | GET | view, widget, agent |
| create | POST | view, agent |
| update | PATCH, POST or PUT | view, agent |
| delete | DELETE | view, agent |

## Register an action table

Start with the [v1 registration requirements](../v1/README.md#registration-review)
for package identity, public client, labels, origin and identity. Use the
[v2 payload schema](../../../schemas/oauth/v2/payload.json). Set
`minimumCapability` to 2. Replace `read` with `actions` and `refreshPolicy`.
Keep the authorization endpoint under the issuer. Token and revocation
endpoints can also be under the exact API origin. Keep the endpoints and
identity route distinct. Review the following fields for each service.

* Map 1–32 local scope keys to distinct provider scopes. Define 1–32 actions
  with unique `operation` IDs. Each has an `action` and nonempty, duplicate-free
  lists of `scopes` (local keys), `callers` and `uses`. Every scope key must be
  used. A user can select fewer scopes if each selected key participates
  in a fully covered action. Require all keys of the invoked action.
* Standard clients use the [v1 browser and identity flow](../v1/README.md#provider-compatibility)
  with the exact scopes requested for this selection. Require a refresh
  token on initial authorization. With `rotate`, require a different refresh
  token on renewal. With `retainIfOmitted`, retain the old token only when
  the provider omits the field. Recheck subject and scope on renewal.
* Grant data uses independently. Display requires `display`. An Agent
  result also requires the selected model purpose. Automation requires
  `automation` and `storage` at execution. A structurally valid row may still
  be unusable under the [live policy](../../v1/README.md#data-uses).

### Standard HTTP actions

Omit `native`. In addition to the five common fields, each action requires
`method`, `path`, `parameters`, `pagination`, `result`, `fields` and `maxBytes`.

1. Place the path below `apiRoot`. A placeholder such as `{id}` occupies
   one whole segment exactly once and requires a string input. Use
   `[A-Za-z0-9_-][A-Za-z0-9._~-]{0,127}` for each literal or substituted
   segment. No action may resolve to an identity or OAuth endpoint.
2. Map each input key to `path`, `query` or, for create and update only,
   `body`. The host constructs query items and a JSON object body. Bound
   strings to 32 KiB, query values to 4096 bytes and the body to 128 KiB.
3. List 1–32 distinct projected scalar names in `fields`. Use `result: null`
   for a single record. A read can name an array in `result` instead.
   Then that array is the only required top-level output and `fields`
   specifies the row projection.
4. Use `pagination: null` unless reading a paginated collection. Otherwise
   map `cursor` to an optional string query key, `limit` to a different
   integer query key, `maximum` to 1–200 and `next` to the optional string
   output key. Omit the initial cursor. Return opaque continuations unchanged
   only to the same read. Stop on a missing continuation and reject repeats.
   The host processes one page per invocation, with at most 200 rows.
5. Set `maxBytes` to 1–1,048,576 for both response and projection. Require
   HTTP 200 (POST also accepts 201) with a UTF-8 JSON object. An empty 204
   cannot verify a delete. Reject error envelopes, empty record projections,
   credential echoes, type mismatches and missing required values. Missing
   or null optional fields are omitted. Reconcile an uncertain write before
   any new attempt.

### Native actions

Set `native: true` only for a supported bare ID. Include only the five
common fields per action. The host fixes transport, input checks, resource
requirements and result projection. Each selected action must match one
compiled route with the same origin, operation, action and scope set.
Signed callers must be a subset of the route's callers. Signed uses can
only narrow available uses. In addition to the four standard actions, a
native route can specify `service/send` or `sync/refresh` under the
[host caller matrix](../../v1/README.md#host-v1-operations).

| Bare ID | Additional review |
| --- | --- |
| `todoist` | Keep read, add and broader write scopes distinct. |
| `linear` | Native identity uses the same `/graphql` path as the API root. |
| `airtable` | Include schema access. Require explicit `revocationURL: null` and the registered fixed loopback port. Disconnect locally and direct the user to revoke at the provider. |
| `dropbox` | Require `retainIfOmitted`. Local file selection has its own grant. Only the separate, connection-free View reads `file/list` and `file/read` on `folder` can accompany signed operations without an action row. |
| `zoom` | Require identity scope and display-only native actions. Agent tools use a separate connection. |
| `trakt` | Require [the exact app link](../../../conformance/oauth/v2/README.md#native-trakt-callback) and approved association for Movies & TV. No loopback fallback. |

All other callback records use `loopback` at `/oauth/ID`. The Airtable
and Trakt exceptions apply only to their native records. Keep the
one-time callback on the initiating client. Revalidate the workspace,
installation, binding, connection generation, caller and resource on
resume, dispatch and delivery.

## Update a snapshot

Use the existing OAuth channel, [envelope](../../../schemas/oauth/v2/envelope.json),
[v1 limits and revision rules](../v1/README.md#snapshot-and-lifecycle) and
[registration history](../../../registry/README.md#oauth-service-profiles).
A schema 2 snapshot contains at least one table and may retain v1 records.
Keep IDs stable and increase both revisions for a profile change. Once
upgraded, neither the snapshot nor a table may downgrade. Retain a
disabled or withdrawn table at a higher revision to stop use. Plan for
old readers to reject schema 2 when their last verified cache expires.

Run the [offline exercise](../../../docs/development.md#check-an-action-table-offline)
before host review. Package matching checks the supplied registration
and declarations. Verify signature, time, history, official package
provenance, provider eligibility and live permissions independently.
