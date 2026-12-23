# OAuth service profiles v1

A component can request one reviewed, read-only service operation from a native
View. The workspace host verifies the installation and a separately signed
[configuration snapshot](../../../schemas/oauth/v1/payload.json). An ordinary
component ZIP cannot register a service. No credential, authorization code,
callback URL or session handle belongs in a component, page, log or model input.

## Component authors

Use the [dedicated connector](../../../conformance/oauth/connector.json) with
the [v1 manifest](../../../conformance/oauth/component.json). Keep
`schemaVersion: 1` and require a stable `minAidesVersion` of 0.8.0 or later
for host v1. A host must also support OAuth configuration v1. Older clients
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
  and `OAuthServiceSnapshot`. These types describe build inputs. There is no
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

The IDs `googledrive` and `googledriveagent` are reserved. Use the
[dedicated Drive host profiles](../../v1/README.md#google-drive-services)
for the separate human and Agent workflows. Neither accepts a standard
OAuth reference or a package-selected Google endpoint.
