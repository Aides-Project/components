# OAuth service profiles v1

A component can request one reviewed, read-only service operation from a native
View. The workspace host verifies the installation and a separately signed
[configuration snapshot](../../../schemas/oauth/v1/payload.json). An ordinary
component ZIP cannot register a service. No credential, authorization code,
callback URL or session handle belongs in a component, page, log or model input.

## Choose a connection

| Need | Registration and authoring path |
| --- | --- |
| One fixed GET for a native View, with a public client and a compatible provider | Use a [standard profile](#component-authors). An already compatible host can accept a new reviewed, signed snapshot without a rebuild. |
| Several fixed HTTP actions, paginated results, Widget or Agent access, or writes on a compatible public client | Review the [v2 action table](../v2/README.md). Keep existing v1 references single-read and View-only. |
| A reserved service, device flow, dynamic registration, Picker or provider-specific identity checks | Use a [dedicated host adapter](#dedicated-services) where available. Adding one or changing its approved client requires host review and a new build. |
| A supported API token, internal connection or application password | Declare the existing connector. Let the user select a restricted credential through native account controls. Keep each binding separate. |
| An Apple device service | Use the [Apple contract](../../v1/README.md#apple-services). Check the selected Mac, signed application, service eligibility and system permission separately. |

If no route applies, leave the operation unavailable. Never substitute a
different account, generic HTTP request, user-entered client ID or alternate
origin to bypass a provider restriction. Package validation, catalog signing,
provider approval and a user's grant are independent checks.

## Dedicated services

The following rules describe host requirements. Availability depends on
the installed build and its approvals. A component cannot enable a route.

| Service | What to keep separate |
| --- | --- |
| [GitHub](../../v1/README.md#github-pull-request-inspection) | An existing fine-grained PAT and an explicitly connected GitHub App user account. Device approval still requires a matching App installation and repository selection. |
| Fastmail | Host-managed dynamic registration for JMAP. Sending requires submission permission and a verified sender. An alias shares the underlying mailbox. |
| Gmail and [Google Drive](../../v1/README.md#google-drive-services) | Four distinct projects and clients per environment. Human REST actions and Agent actions have independent grants for each product. Agent requests use only the reviewed provider MCP tools. Never feed a manual Gmail read to an Agent or use it for background indexing. Drive Picker stays with the corresponding client. Drive Agent access is read-only, local and limited to a private task. |
| Outlook and OneDrive | Separate delegated clients. Request only the mail actions or file access required. A mail grant cannot authorize a drive root. Recheck each selected root. |
| Cloudflare | A restricted API token and optional OAuth are independent. Check the selected account and zone. Read DNS records only with the additional grant. |
| [WordPress.com REST](https://developer.wordpress.com/docs/api/oauth2/) | The authorization code exchange requires a confidential client. Keep WordPress.com and its subdomains outside both public-client tables. Leave this path disabled until a trusted exchange service is reviewed. The local WordPress application-password connection is for self-hosted sites only. |
| Vercel | Sign-in establishes identity. Read access also requires approved API permissions for the selected team, project and operation. Never substitute a personal token. |

For a dedicated client, host maintainers review the public client identity,
environment, purpose, callback or device flow, scope ceiling, approval record
and distribution eligibility before rebuilding. Test clients stay in
dedicated test builds. A successful test grants no production access.
Fastmail registers dynamically under its own host checks. Keep registrations,
account credentials and review evidence outside component repositories.

The [reservation list](../../../conformance/oauth/reserved.json) applies to
both public-client versions even when a dedicated service is unavailable.
The [validator](../../../sdk/testing/oauth.mts) checks exact IDs in
`services`, including reviewed Google and Graph products and each
[grouped source](../../v1/README.md#grouped-sources) with and without
the single `agent` suffix. Check the issuer, API origin, endpoint hosts
and package connection independently.

* `domains` covers each listed domain and every subdomain. This includes
  `myshopify.com` and individual shops.
* `hosts` covers only the exact DNS names. For example, `app.asana.com`
  is protected. A similar name still needs its own registration and
  review. The host rejects private suffixes independently.
* The [additional v2 exclusions](../../../conformance/oauth/v2/reserved.json)
  apply only to action tables. A retained v1 profile still uses v1 rules.

In particular, `oauth.githubapp` is invalid. A renamed entry cannot authorize
`https://api.github.com`. Apply the same rule to disabled or withdrawn
profiles whose IDs and origins remain protected by the host.

## Component authors

Use the [dedicated connector](../../../conformance/oauth/connector.json) with
the [current manifest](../../../conformance/oauth/current/component.json).
Keep `schemaVersion: 1` and set `minAidesVersion` to at least 0.8.6 for
[the new directory](../../v1/README.md#connector-paths). The
[legacy manifest](../../../conformance/oauth/component.json) tests the
original host v1 minimum of 0.8.0. Keep it for compatibility checks only.
A host must also support OAuth configuration v1. Older clients
or servers lacking the required protocol cannot perform this read. Never
substitute a typed token, a generic HTTP declaration or a second destination.

* Use the service ID for the manifest connector entry, connection ID and
  operation connection. Supply only the approved API origin. The operation
  references `oauth.<id>` in its host execution profile. No other field in
  that profile is permitted.
* Declare exactly one resource with id `service` and type `resource`. Bind
  its value to the service ID. Select the authorized account and grant the
  read for that installation and Area independently. A second installation
  or a service at the same origin receives no grant by association.
* Declare one host v1 `service/read` operation with the approved operation
  ID, availability `["view"]`, effects `read` and `outbound`, and resource
  list `["service"]`. The input is a closed empty object. The output is a
  closed object with exactly the approved fields, all required. Each field
  has only a type of string, boolean, integer or number. Use separate
  connectors for unrelated operations.
* Require the connector on the View and reference its operation with empty
  input. Supply English source messages in `locales/en.json` for modern
  presentations. Localize display strings independently of service IDs,
  bindings, scopes and projected data. A language change cannot start a read.
* The [SDK](../../../sdk/typescript/index.d.ts) provides
  `OAuthServiceConnector`, `OAuthServiceOperation`, `OAuthServiceProfile`
  and `OAuthServiceSnapshot`. Use `OAuthServiceProfileV1` and
  `OAuthServiceSnapshotV1` for v1-only code. These types describe build inputs. There is no
  component script method to perform OAuth or obtain the credential.

Validate the directory and final ZIP with the [offline checks](../../../docs/development.md#check-a-standard-oauth-reference).
A valid declaration still needs a matching official installation, an active
profile, a current account and live permission at execution time.

## Registration review

Review the [synthetic payload](../../../conformance/oauth/payload.json) and
[separate source](../../../conformance/oauth/source.json) before registering
a real provider. The demonstration addresses and IDs are for local testing
only. Submit reviewed metadata through the registry's protected process,
outside the package. Record the registered public desktop client, ownership,
allowed callback, minimum read scope, test account conditions and review
status. Keep unregistered services unavailable.

| Profile fields | Review |
| --- | --- |
| id, entry, declaration | Identical, unique service ID of 1–58 lowercase ASCII letters, digits and hyphens starting with a letter. IDs reserved for built-in adapters are excluded. |
| component, repository, repositoryID, ownerID | Match the manifest, exact Aides-Project/comp-COMPONENT path, numeric repository ID and pinned organization ID. Resolve from authenticated release metadata. A fork or local import cannot match. |
| name, nameZh | Required English and optional Simplified Chinese labels, each 1–160 UTF-8 bytes. Exclude control, formatting and line separator characters and surrounding whitespace. |
| status, revision, minimumCapability | Use active, disabled or withdrawn and positive safe integers. Only active profiles with capability 1 are usable by a v1 host. |
| clientType, clientID, issuer | Use a registered public desktop client with a fixed public ID. The authorization server identifier is an HTTPS origin. Never supply a client secret. |
| authorizationURL, tokenURL, revocationURL | Three distinct fixed endpoints under the exact issuer origin. |
| callbackType, callbackPath | Use loopback and the exact path /oauth/ID. Support a short-lived listener on the initiating device with a dynamic port. |
| origin, apiRoot, identityPath, identityField | Set a fixed API origin, absolute root and identity route below it. Return a stable provider-verified string identity in one top-level field. |
| scopes, read | Map the single read key to one actual minimal scope. Specify a GET path below the root, operation ID, 1–32 unique top-level fields, scope read and only the view caller. |

All five complete endpoint URLs must differ. Use lowercase public DNS names,
without IP literals, ports, credentials, query strings or fragments. Fixed
paths are at most 512 ASCII characters with nonempty segments of at most 128.
Templates, percent encoding and dot segments are forbidden. Reserved provider
domains and their subdomains stay with their reviewed adapters. The
[shared checks](../../../sdk/testing/oauth.mts) also exclude sensitive
field names after lowercasing and removing underscores. A projection may
never expose credentials, even under another name.

## Provider compatibility

The host uses a system browser, authorization code with S256 PKCE and a
single-use state bound to the initiating device and original redirect URI.
The callback must return an exact issuer identifier in `iss`. Exchange and
refresh run on the workspace host. Both require HTTP 200 JSON with a Bearer
access token, refresh token, positive integer expiry of at most 315360000
seconds and the exact approved scope. Refresh must rotate the refresh token.
Revocation accepts a form POST with the public client ID, token and
`refresh_token` hint. Do not use this contract for a confidential client,
dynamic registration, bespoke identity validation or broader access.

Identity and business reads use fixed HTTPS GETs with host-managed Bearer
authentication and JSON response negotiation. Identity requires HTTP 200
and a top-level string of 1–512 UTF-8 bytes without controls or surrounding
whitespace. The business response must be an HTTP 200 UTF-8 JSON object
within 256 KiB. Only approved scalar fields can be returned, up to 8 KiB
per string and 32 KiB in the projection. Neither the caller nor the package
can choose a path, header, query or account identity.

## Snapshot and lifecycle

The [envelope](../../../schemas/oauth/v1/envelope.json) uses the
[registry signature format](../../registry/v2/README.md) with independently
tracked OAuth history at `https://registry.aides.dev/oauth/v1/index.json`.
Pin trusted keys separately. Limit the envelope to 2 MiB and the decoded
payload to 1 MiB. Verify the signature on the exact payload bytes. Require
strict UTF-8 without a BOM, unique keys, depth at most 16, no unknown keys
and only positive safe integer literals without exponent or fraction.

Require kind `aides.oauth`, schemaVersion 1 and UTC timestamps precise to
seconds, years 2000–9999. Lifetime is positive and at most 14 days. Allow
at most 300 seconds of future issuance skew and no expired snapshot.
Order at most 256 profiles by strictly increasing ASCII ID. Each component
maps to one repository ID and vice versa. Multiple profiles can serve one
component through separate connectors.

Keep the last accepted revision and digest. Accept a repeated snapshot
revision only for identical bytes. Retain every previous profile, including
disabled and withdrawn records. Increase the snapshot and profile revisions
for every profile edit. Changes limited to names and revision preserve
authorization. A changed endpoint, permission, identity, source or status
breaks continuity. Require fresh authorization and keep old credentials
away from new endpoints. Restore a withdrawn service only with a higher
reviewed revision. A failed download may use an unexpired verified cache.
Never infer trust from the component's display fields, a user URL or a stale
cache. Existing signed catalog v1 and v2 packages stay byte-for-byte intact.

## Account and operation approval

A user may start a supported sign-in on a paired device. Complete only
the original session on its initiating device. The workspace host handles
credential exchange, storage and renewal. Never collect authorization
responses in component UI, chat, fixtures or logs. A repeated account label
or a common provider identity cannot transfer a credential or grant between
installations, services, environments or purposes.

Check the active workspace, installation, Area, binding, account, caller,
resource and operation again at execution. A provider scope is an upper
bound. Honor host policy, destination checks and required confirmations.
Pause or revocation blocks further use. Discard stale replies and request
fresh consent when identity or authority changes. Keep uncertain writes
pending until the host reconciles delivery. Distinguish local disconnect,
provider revocation and deletion of retained data in every status message.
