# Component SDK

The [runtime interfaces](typescript/index.d.ts) describe the restricted
script environment. Keep the Node testing helpers, authorization metadata
and fixtures outside the package. Use only reviewed synthetic inputs.
The helpers run offline and never dispatch a provider operation.

Place new declarations in `component/connectors/` and reference them
from the manifest with paths such as `connectors/demo.json`. Use
`connectors/scripts/` for referenced JavaScript. The
[package layout](../specifications/v1/README.md#connector-paths) requires
`minAidesVersion` of at least 0.8.6 even when the operation protocol
supports earlier hosts. Follow the [migration steps](../docs/development.md#add-or-migrate-connectors)
when updating an existing project.

## Check a service declaration

Keep manifest schema and host execution at version 1. A standard action
table uses `oauth.v2.<service>`, a protocol minimum of 0.8.3 and an independent
`ecosystemServices: 2` marker alongside `service: 1`. The host advertises the
marker. A package cannot add it as an executable capability. Use
[`OAuthServiceConnectorV2` and `OAuthServiceOperationV2`](typescript/oauth.d.ts)
for this form. The [connector fixture](../conformance/oauth/v2/connector.json)
includes a paginated read and a separately authorized update.

* Use the service ID for the connector, the single connection and every
  operation connection. Declare one `service` resource. Keep 1–32 unique
  operations on that profile. No transport details belong in the package.
* Declare the action and `outbound` as the only effects. Grant each caller
  independently. Standard reads support View, Agent and Widget. Standard
  writes support View and Agent. A script never calls these actions.
* Close each object with `additionalProperties: false`, `properties` and a
  `required` array. Use at most 32 scalar parameters. Return approved
  scalar fields or a collection of flat rows with an optional next cursor.
  Omit missing optional fields. Path arguments require strings and a
  pagination limit requires an integer. The signed action fixes the exact
  projection, bounds, scope names, callers and permitted data uses.
* For isolated authoring checks run `hostIssue(op)` from
  [host.mts](testing/host.mts) on each operation and
  `oauthConnectorIssue(connector, entryID)` from [oauth.mts](testing/oauth.mts)
  on the raw connector. Each returns the failing field or `undefined`.
  Validate the complete manifest and ZIP with the CLI as well.

The original `OAuthServiceConnector` and `OAuthServiceOperation` keep the
single `oauth.<service>` View read. Use `mockOAuthRead` only for this form.
A v2 operation cannot be simulated by falling back to that mock.

## Check a grouped source

Use [ServiceGroupConnector and ServiceGroupOperation](typescript/service-groups.d.ts)
for one dedicated source. Each signed-in source has its own entry, profile,
connection and exact host origin. A public read such as Wikipedia omits
the connection. A bound Nextcloud, Mastodon or Shopify declaration contains
the reviewed placeholder only. Configure the actual instance or tenant in
the host. A source and its Agent alias never share authorization.

Grouped sources require protocol support from 0.8.3. Keep the manifest and host
execution at version 1. Check `ServiceGroupRequirements` against the
inspection output for the whole installation. Expect `serviceGroups: 1`
and `ecosystemServices: 2` alongside the requested capabilities. Neither
marker is executable. A `ServiceGroupProfile` identifies a wire requirement.
Only reviewed entries can be used in a connector. Both standard OAuth
versions reserve all group names and their single Agent suffix.

Run this offline from the tools root with a local JSON declaration.

~~~sh
node --input-type=module - conformance/service-groups/component/connectors/asana.json asana <<'END'
import {readFileSync} from 'node:fs'
import {serviceGroupConnectorIssue} from './sdk/testing/index.mts'
const [path,entry]=process.argv.slice(2)
const issue=serviceGroupConnectorIssue(JSON.parse(readFileSync(path,'utf8')),entry)
if (issue) throw new Error('Check '+issue)
END
~~~

The [reviewed route table](../specifications/v1/service-group-routes.json)
fixes the operation, adapter, action, caller ceiling, effects, resource and
origin for each entry. A declaration may omit operations or callers. Validate
each connector separately. Use the CLI to validate the package and ZIP.
Only the host verifies the active route, user, account, data uses and grants.

* Health records stay in the View. Bot Widgets may request only `status`
  with the channel's own resource and the closed five-field projection.
  All other bot operations require the View.
* Each business Widget has a separate approved read. A count cannot authorize
  the underlying transactions, contacts or issue details.
* Wikipedia, Wikidata and The Met may include the dedicated local bookmark
  dataset and matching storage operations. Keep each source separate. The
  Widget reads saved citations locally. It cannot request articles or images.
* The AniList types support review fixtures only. A valid declaration
  does not enable that service in production.

Maintainers regenerate the standalone declaration bundle after checking
the route table against the host. Copy all `sdk/typescript/*.d.ts` together
for type-only use. Run the Node helpers from the complete tools checkout.

~~~sh
node sdk/typescript/generate-service-groups.mts > sdk/typescript/service-group-routes.d.ts
node --test sdk/test/service-group*.test.mts cli/test/service-groups-schema.test.mts
~~~

## Inspect a snapshot offline

Use the shared parser from the repository root with Node 24.12 or later.

~~~js
import {readFileSync} from 'node:fs'
import {parseOAuthSnapshot} from './sdk/testing/index.mts'

const payload = readFileSync('conformance/oauth/v2/payload.json')
const snapshot = parseOAuthSnapshot(payload)
for (const profile of snapshot.profiles) {
  const count = 'actions' in profile ? profile.actions.length : 1
  console.log(profile.id, profile.status, count)
}
~~~

`OAuthServiceSnapshot` and `OAuthServiceProfile` are unions. Narrow a
snapshot on `schemaVersion`. A v2 snapshot can retain v1 profiles in any
status. Narrow each profile using `'actions' in profile`. Use the explicit
`V1` and `V2` type suffixes when a single version is required.
`parseOAuthSnapshot` accepts raw bytes or a string so it can check duplicate
keys and integer literals. It validates structure only. The host still
verifies signature, expiry, revision history, package provenance, approved
source, current subject, selected resources and grants.

A reviewed `native: true` record instead selects the compiled adapter by
bare service ID. Its actions contain operation, action, scopes, callers and
uses. Keep transport settings in the reviewed host implementation.

In a v2 profile with `native: true` and `id: "airtable"`, include
`"revocationURL": null` even for disabled and withdrawn records. This
signals manual revocation. Disconnect locally and direct the user to
revoke access in Airtable. Never send tokens to a settings page or
report provider revocation based on a local disconnect. Every other
profile requires an endpoint string, including standard profiles with
the same ID and retained v1 records.

The [disabled Trakt fixture](../conformance/oauth/v2/trakt.json) shows the
only v2 profile requiring `callbackType: "appLink"`. It selects
`native: true`, `id: "trakt"` and the exact `callbackPath: "/oauth/trakt"`.
The host owns the fixed HTTPS redirect and verifies app association.
Keep sign-in unavailable without that registration. Never fall back to a
local listener. All other records use `loopback`, including v1 and standard
v2 records named `trakt`. Narrow on `profile.callbackType` before using
the native fields.

For scheduled refresh use a dedicated `EcosystemSyncOperation` with
`sync: 1`, `ecosystemServices: 2`, caller `automation`, action `refresh`
and effects `read` and `outbound`. Obtain separate permission for automation,
storage and any display of cached results. Keep cursors, account generations,
conflict checks and checkpoint commits on the host. Show staleness and
preserve pending edits when the source revision changes.

## Reproduce the offline checks

~~~sh
node --test sdk/test/*.test.mts cli/test/oauth*.test.mts
tsc --strict --noEmit --module nodenext sdk/test/*-types.mts
fixture=conformance/oauth/v2
work=$(mktemp -d)
mkdir -p "$work/package/connectors"
cp "$fixture/current/component.json" "$work/package/"
cp "$fixture/connector.json" "$work/package/connectors/demo.json"
node cli/index.mts inspect "$work/package"
node cli/index.mts package "$work/package" "$work"
zip="$work/demo-1.0.0.zip"
node cli/index.mts verify "$zip" "$zip.sha256"
node cli/index.mts oauth "$fixture/payload.json" "$zip" conformance/oauth/source.json
~~~

The last check matches the package against synthetic metadata. It grants
no permission and creates no service registration. For live host testing,
follow the [isolated installation guide](../docs/development.md#reproduce-an-isolated-installation).
