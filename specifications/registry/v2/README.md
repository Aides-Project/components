# Aides signed catalog v2

Fetch **https://registry.aides.dev/v2/index.json**. Apply the [v1 verification
and installation rules](../v1/README.md) with these protocol changes.

1. Require the [envelope](../../../schemas/registry/v2/envelope.json) and
   [payload](../../../schemas/registry/v2/payload.json) with signed
   schemaVersion exactly 2. Pin the expected channel before downloading.
   Both channels use the same pinned Ed25519 trust root and signature over
   the exact payload bytes. Reject even a correctly signed v1 document.
2. Persist the verified bytes and highest revision and digest atomically
   under a new v2 key. Keep v1 state intact. Each series starts at revision
   1. Never compare revisions across channels or fall back to another channel
   during outages, installation or automatic updates. Audit snapshots use
   /v2/snapshots/REVISION.json.
3. Allow the host adapter only with a stable minAidesVersion of at least
   0.8.0. Preserve the original projection and all declared effects.
   Check [host v1](../../v1/README.md#host-v1-operations) declarations in
   the canonical ZIP. Require local and paired capability negotiation and
   explicit grants independently. The catalog version does not change the
   component manifest, execution or native presentation version.
4. Older components can still appear. Reuse the same immutable
   /packages/ID/VERSION/ID-VERSION.zip and SHA-256 across channels. Reject
   changes to an already published version.

Use the [Node verifier](../../../registry/verify.mts) with
`verify(document, keys, previous, Date.now(), 2)`. For the first verification
pass undefined as previous. Otherwise pass `{schemaVersion:2, revision, digest}`.
An unversioned watermark belongs to v1 only. Both verify and validatePayload
default to the legacy channel.
