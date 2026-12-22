# Aides signed catalog v1

Use HTTPS GET on **https://registry.aides.dev/v1/index.json** with no redirects, credentials or cookies. Limit both catalog and package downloads to 5 MiB including streaming responses. An unavailable or invalid catalog blocks new official deliveries. Keep the existing installations, local data, permissions and independently distributed packages usable. A verified cache can be shown with its date and a warning in read-only mode.

## Verify the envelope

1. Require strict UTF-8 JSON, at most 16 levels, unique object keys including escaped forms, no unpaired surrogates, and exactly the fields in the [envelope](../../../schemas/registry/v1/envelope.json). Require nonnegative decimal integer literals in the safe integer range through 9007199254740991. Reject unknown fields. Use canonical padded standard Base64 without whitespace.
2. Use the local keyring to map keyId to a trusted 32-byte Ed25519 public key. Reject unknown key IDs. Verify the 64-byte signature over the exact decoded payload bytes before parsing their contents. Keep the SHA-256 of those bytes in lower-case hex. Never accept a key, algorithm or package URL from the envelope.
3. Enforce the [payload schema](../../../schemas/registry/v1/payload.json) and the additional rules below. UTC timestamps have whole-second precision. Reject a start more than five minutes ahead of the current time. The expiry must be in the future, strictly after issue, at most fourteen days later.
4. Compare against the persistent highest verified revision. Reject older revisions and any different payload digest at the same revision. Commit the new high-water mark with the verified response atomically. Serialize refreshes. Never reset this record on an ordinary cache clear. Unseen clients rely on the time limit until they have a verified revision.
5. Each ID has one recommendation. Require strict ascending ASCII ID order. Reject duplicate repository IDs or paths. Require the exact repository Aides-Project/comp-ID with owner ID 368857922. Preserve the numeric repository ID as a separate identity check. Versions have three stable decimal parts with no leading zeroes, each in the safe integer range. The full Git commit may be 40 or 64 lower-case hex characters. It is separate from the ZIP SHA-256.
6. A package resides only at **https://registry.aides.dev/packages/ID/VERSION/ID-VERSION.zip**. Confirm its byte length, SHA-256, canonical container, [Component v1 declarations](../../v1/README.md), host compatibility, source, filename, identity and capability projection. Fetch a current verified index again before installation. Changed recommendations require fresh confirmation. A newer revision covering an unchanged entry can continue.

## Display fields and authorization

Use an empty description for a missing description. Omit absent optional fields. Project manifest entries as kind and id, first connector, then skill, view, widget, preserving declaration order in each group. List every operation in connector and operation declaration order, including script-only reads. Reject duplicate kind/ID pairs, duplicate connector/operation pairs and missing connector references.

Preserve the effects and availability arrays in order with unique members. Include the connector's resource types, deduplicated in declaration order. Empty resources means no explicitly declared types. A CLI may still require a folder binding. Include the operation connection ID if declared. Use the HTTPS origin of the execution URL or the associated connection, with canonical lower-case DNS labels and no port, user information, query, path or fragment. Include the fixed execution program if present. The CLI's inspect command uses the same [projection](../../../registry/package.mts).

These declarations describe requests. Only the host can install, authorize, select resources or schedule operations. Match updates by numeric source identity and ID. Reject downgrades, same-version changes, removed entries and source conflicts. Historical snapshots at /v1/snapshots/REVISION.json serve audit only. Remove an entry in a newer signed revision to withdraw it. Existing independent GitHub and local installations retain their sources.

See the [Node verifier](../../../registry/verify.mts) and [synthetic cross-platform test vectors](../../../conformance/registry/vectors.json). Pin the verifier and trusted keys through a reviewed application or build update. During key rotation, ship both public keys first, switch the signer with a higher revision, then retire the old key after migration.

### Development compatibility

Development mirrors with independent test keys may exercise the host adapter
and require minAidesVersion 0.8.0 or later. Keep the adapter and exact effects
in the signed projection. An older reader rejects the entire catalog on an
unknown adapter before checking individual minimum versions. Never substitute
a legacy adapter or downplay the requested authority. The publisher blocks
these entries for pinned production signing IDs before writing any object.
Use a separately versioned catalog and coordinated client and website support
before publishing packages that require this capability. The legacy v1
production channel must remain readable by existing installations.
