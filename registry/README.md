# Official catalog operations

The signed [v1](../specifications/registry/v1/README.md) and
[v2](../specifications/registry/v2/README.md) channels are independent of
the component manifest version. Read the [registration rules](entries/README.md).
Keep the earlier unsigned index-v1.json frozen byte for byte. Use only the
last successfully verified publication for the selected channel.

| Channel | Public pointer | Recommendation |
| --- | --- | --- |
| Legacy | https://registry.aides.dev/v1/index.json | Compatible packages below minAidesVersion 0.8.0, with no host adapter |
| Current | https://registry.aides.dev/v2/index.json | Latest eligible release, including host v1 starting at 0.8.0 |

When a new tag requires 0.8, rebuild the previously signed v1 recommendation
from its exact Git tag. Recheck identity, protected main ancestry, successful
CI, workflow pin, file modes, blob hashes, manifest and digest. No prior v1
recommendation means no legacy entry. A missing tag or failed check stops
the scan. Follow the withdrawal procedure to drop a version deliberately.
Never substitute an arbitrary older tag. Keep the old reviewed workflow
pins while any retained version uses them.

New registrations and new releases with connectors must use
[the current paths](../specifications/v1/README.md#connector-paths) and
require at least Aides 0.8.6. A legacy path is eligible for renewal only
when the version, commit and ZIP digest match a previously verified
recommendation. Recheck the original tag and its reviewed workflow.
Keep the old archive intact and publish a migration under a new version.

## Validate and prepare

Use Node.js 24.12 or newer from the repository root. No dependency installation is needed.

~~~sh
node --test cli/test/*.test.mts
node registry/generate.mts
node registry/generate.mts --scan
node registry/generate.mts --verify downloaded-v1.json v1
node registry/generate.mts --verify downloaded-v2.json v2
~~~

The first two commands work offline. Scanning reads the signed public pointers and matching snapshots, then verifies public GitHub sources and eligible package bytes in memory. A missing v1 pointer blocks publication. A missing v2 pointer is allowed for initial rollout. The final two commands each check a downloaded envelope with the pinned public keys. Consumers also persist their highest revision and payload digest as described in the protocol. Never use a key from a download.

1. Protect main against deletion and force pushes. Protect v* tags against modification and deletion. Verify the numeric GitHub organization and repository IDs before accepting a registration. Register the intended category and pin the reviewed shared workflow commit. Keep all eligible tags on a revision with an approved check workflow.
2. Verify the manifest, run project tests and inspect the final canonical ZIP in an isolated host. Create an authorized vX.Y.Z tag at the successful main commit. Keep historical tags in place. An official tag runs validation with read-only permissions. It never writes to the registry or creates a GitHub Release.
3. The central scanner finds the highest eligible stable version, confirms GitHub identity, protected branch membership, the latest successful push checks on that commit with the pinned workflow, file modes and Git blob hashes, and the tag again after packaging. It builds the ZIP from tracked component files using the reviewed central CLI. It never executes code from the source repositories. Verify that the Actions logs show the expected package version, commit, tool revision, CI run, size and digest.
4. Run **Official registry** in preflight mode from the current protected main. The signer checks a fresh domain-separated challenge in memory. No package, signature, registry pointer or private material is published. A separate step scans public sources. Investigate mismatches before enabling publication.

## Production boundary

Limit the registry-production environment to main on this repository. Keep a protected recovery copy of the independent Ed25519 signing credential with the operator. Register the raw 32-byte Base64 public key in keys.json and trusted consumers after a recovery test. Store the PKCS8 DER Base64 private key only as the REGISTRY_ED25519_PRIVATE_KEY environment secret. Grant R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY object read and write access only on aides-registry. Set CLOUDFLARE_ACCOUNT_ID as an environment variable. Never share these secrets with component repositories, PR jobs, the website or application publishing.

Bind registry.aides.dev to this bucket and disable its development URL. Use the public cache policies carried on the objects. To refresh only the exact changed URLs immediately, optionally supply a zone-scoped CACHE_PURGE_TOKEN secret and CLOUDFLARE_ZONE_ID variable. Otherwise the job waits for cache expiry. Optionally configure WEBSITE_DISPATCH_TOKEN for the website repository's registry-published notification. A periodic website reconciliation is still needed to recover missed notifications.

## Protected rollout

1. Keep the existing REGISTRY_ENABLED=true in registry-production. Leave
   REGISTRY_V2_ENABLED unset until authorized. Only v1 renews in this state.
   Neither v2 snapshots, v2-only packages nor v2 notifications are published.
2. Run **Official registry** on the current protected main with mode preflight.
   Check the signer, every source and both projected lists. The signer step
   has no storage access. The public scan has no signing or bucket credentials.
   Compare retained tags and digests against the existing signed v1 pointer.
   Confirm each newly registered source has an eligible stable tag. Review
   client and website readiness for v2, including separate revision state.
3. Once authorized, set REGISTRY_V2_ENABLED=true in the protected environment
   and run publish on the same reviewed main. Leave both flags enabled for
   renewals. Check each public pointer with the explicit verification command
   above, compare its snapshot and each package digest, then verify website
   sync. The website event carries the v2 revision when v2 changes. Before
   opt-in it retains the original v1 notification format.
4. For emergency suspension disable REGISTRY_ENABLED for both channels.
   Disabling only REGISTRY_V2_ENABLED stops v2 writes including withdrawals
   and renewal. It does not invalidate already delivered bytes. To remove a
   recommendation, publish a reviewed withdrawal on each affected channel.

A six-hour schedule and an optional registry-rescan repository dispatch trigger the same reconciliation. Dispatch inputs cannot choose a package, source, URL, key or version. If disabled, scheduled reconciliation leaves production alone. Explicit publish requests fail closed.

## Validate and recover

The publisher verifies all enabled packages and stages both snapshots
before committing either pointer. Each channel uses a separate revision,
snapshot path, signature and ETag. A failure between commits can leave just
one pointer advanced. Re-run on current main to rescan both actual heads,
reuse matching immutable bytes and complete the pending channel. Check the
public website separately if the job stopped during notification. Never
delete pointers or snapshots, lower a revision or reset client watermarks.

The publisher uses conditional writes. It compares existing object bytes, checks each ZIP on the public domain, publishes the immutable snapshot, verifies it publicly and only then advances the current index with the previously read ETag. It verifies the committed origin bytes and public response. Unchanged recommendations are renewed after seven days with a fourteen-day lifetime. Observe the run summary and investigate the three-day expiry warning immediately. A lost website notification needs only a website sync.

For an interrupted publication, re-run the job from current main. Identical packages and valid matching snapshots are reused. A conflicting snapshot slot is skipped. An immutable package mismatch requires an investigation and a higher release. A source, CI or network failure stops publication and preserves the last pointer. For a stale CDN response, refresh only the affected object and confirm the public download again. Do not delete the old snapshots.

Withdraw an affected version using withdrawnThrough, or suspend the source completely as described in [entries](entries/README.md). Publish a higher revision, refresh its pointer, verify the website removal, and block the affected object separately during an emergency. Do not restore an old pointer to reverse an error. Publish the corrected entries in a new revision. Existing user installations and local data stay intact.

For key rotation, distribute both trusted keys through reviewed client and website updates, verify recovery of the new key, switch the signer and signingID, republish, and retire the prior key deliberately. If a key may have leaked, disable publication immediately, revoke access, and distribute replacement trust through an independently authenticated application update.

After an outage longer than the signing lifetime, consumers still reject the expired catalog. The publisher can recover its revision and identity history by rechecking the old signed bytes at their last valid instant and matching the archived snapshot. It must finish a fresh upstream validation and publish a higher signed revision. Invalid signatures and missing snapshots always block recovery.

## Retiring a component

Follow the [registration rules](entries/README.md#stop-recommendations).
Use a withdrawal floor to remove the verified versions from both channels.
Check the updated pointers and website, then finish any intended release
record maintenance before marking the registration retired. Keep the
repository available until all consumers of the registration are ready.

Before enabling retirement, prevent new central and single-repository
showcase runs and wait for earlier runs to finish or confirm their
cancellation. The single-repository workflow reads the registration from
the current protected central main at startup and again when the release
CLI starts. Before each write the CLI rechecks the tag and GitHub Release
state without reloading the registration. Retirement cannot cancel work
already in flight.

The optional retirement marker lives only in the central registration.
The publisher accepts prior registrations, signed v1/v2 heads and immutable
snapshots unchanged. A renewed catalog simply omits the component, so the
client wire format and rollback checks stay the same. A channel disabled
for writes keeps its prior pointer until separately renewed. Old cached
copies can remain visible until refresh or expiry.

Older tools that reject unknown registration fields cannot read the new
entry. Review component-specific showcase pins and central tooling before
enabling retirement, including any archived repositories. Do not combine
an old publisher with new registration data. If rolling back the tools,
restore compatible registration data in the same review, keep the withdrawal
floor and verify that any higher tag cannot re-enter distribution. Preserve
all previously signed history.

## Reusable workflow rotation

Audit the full commit of check.yml in the tools repository. Compare its checkout permissions and companion release workflow. Add a reviewed immutable revision to reviewedChecks in registry/sources.mts before migrating package workflows. For each tag, the resolver requires the successful push on protected main, the same repository IDs, and a single referenced check workflow whose full path and resolved SHA agree. The scanner records the actual revision per package. Keep previous pins until every eligible tag using them has been replaced or deliberately withdrawn. A retired pin fails closed.

Add new pins directly to `reviewedChecks`. The fixed `legacyChecks` set
keeps existing releases eligible for renewal without fetching root documents.
For every newer pin and every first registration, the resolver reads the
English README and changelog as regular Git blobs from the same tagged
tree as the package. It checks their sizes, Git IDs, UTF-8 and
[publication format](../docs/publication.md#check-a-version). The first
numbered changelog section must match both the tag and manifest and
contain categorized changes. Passing a development push check with
Unreleased alone cannot qualify a release. A later README edit on main
does not change tagged content. Withdrawals do not require these files.

The [OAuth template](https://github.com/Aides-Project/template-comp-repo/tree/d00d6d264f5ffe165832044b1dac94066ff8c07df1f653d598d2a7719b521a4d)
pins both reusable workflows to
`979c7e822a3f569750b74ede48faa4b0455fa79f`. Compared with `e1337eb`,
the workflow files are unchanged. The CLI and SDK now check dedicated
OAuth connectors and the CLI can match a ZIP against a separate profile
and source record. Keep all three references in the template's check and
release workflows aligned when rotating this pin.

Two reviewed Apple workflow revisions remain eligible for existing callers.
[The first](https://github.com/Aides-Project/components/actions/runs/51343410275)
(`f2e094764acd8a3b23902e90431e4d6588d29020`) adds Apple tests to the shared
check. [The second](https://github.com/Aides-Project/components/actions/runs/51350464365)
(`07850b93df625466e0aa34ba7fdd6c41aa94cb81`) keeps those workflow files
and adds optional dataset migrations to the CLI. Neither revision supports
the dedicated Drive contracts. [The reviewed Drive revision](https://github.com/Aides-Project/components/actions/runs/51352819988)
(`1148f26b28a698cbe842ac3bab62f0c66e4125aa`) runs the Apple, Drive and
dataset migration suites in each reusable check. The companion release
workflow and permissions are unchanged.
[Native controls and forecast checks](https://github.com/Aides-Project/components/actions/runs/51356807597)
(`45e231ea32c70aa662420b04540234324b89ae4a`) add v4 controls, display-only
weather restrictions and native localization checks with the same workflow
permissions. [The map preview revision](https://github.com/Aides-Project/components/actions/runs/51358604033)
(`bb2d56b006abea5aeef6d83cda1ef158d635e01b`) verifies declared map actions
and limits optional localized labels to dedicated map controls.
[Panel and configuration labels](https://github.com/Aides-Project/components/actions/runs/51359733317)
(`5e3d8703b6fb866105a1fd88a3a529104d2b8a6e`) match the native contexts
and the Dictionary example now uses the desktop lookup response.
[Typed lookup example](https://github.com/Aides-Project/components/actions/runs/51360168117)
(`1e0dbc31301348e69835eaa5a08df7d876e994f8`) checks the concrete declaration
without relying on globally installed Node types.
[WebDAV labels](https://github.com/Aides-Project/components/actions/runs/51366432349)
(`f1d1bbafa0307138d68067121f5e02eb0ff8376d`) checks localized labels for WebDAV states, item types
and snapshot freshness in Views and Widgets.
Existing releases keep their original workflow revisions.

The Aides 0.8.3 tools revision
(`62a415fbe88026cf3556d43ffaf778fe7aac7020`) validates service groups and
OAuth action tables. Compared with `828107a216a45b46ed651277db66817246dd186d`,
the reusable check adds chat tests. Its read-only permissions, pinned
checkouts without persisted credentials and companion release workflow
are unchanged. The registry checks tagged publication documents on every
scan with this pin, including for SHA-256 component repositories.

Run `node --test cli/test/sources.test.mts cli/test/workflow.test.mts` to
check the workflow evidence and project test discovery offline. A successful
template run confirms which workflow was used. Each registered package
still needs a successful push check on its own protected main at the
tagged commit. An unknown revision, a path and SHA mismatch or multiple
references block publication. Approving a workflow grants no service access.

A failed source stops the scan before storage writes. Inspect the reported ID and prior version. On rate limiting, wait until the reported reset or retry interval and rerun the full scan. The expiry warning includes the absolute deadline. Restore a healthy source or use a reviewed withdrawal before that time. Never renew from unchecked data or restore an expired pointer.

## OAuth service profiles

The independent `oauth/v1/index.json` channel uses the same pinned Ed25519
envelope. Its signed payload has kind `aides.oauth` and schemaVersion 1 or 2.
Both schemas share the same OAuth pointer, revision history and rollback floor.
A v1 or v2 catalog cannot substitute for this document. The endpoint is
reserved at https://registry.aides.dev/oauth/v1/index.json. This repository
does not enable OAuth publication or register a live service by default.

Check a downloaded envelope with the reviewed public keys. After bootstrap
always supply the last accepted signed envelope as the second file.

~~~sh
node registry/generate.mts --verify-oauth current.json previous.json
~~~

The command reports only the revision, expiry, count, digest and signing key
identifier. Persist the complete last accepted envelope and its revision and
digest atomically in the workspace, separate from both catalogs. The signer
and verifier require a valid signature even on an expired predecessor. Expiry
never resets history. Reject malformed, oversized, expired or future-dated
updates. Allow at most 300 seconds of clock skew on issuance and 14 days of
validity, with at most 2 MiB for an envelope and 1 MiB for the signed bytes.

Keep all prior profile IDs, including disabled and withdrawn services.
Increment the snapshot revision for any byte change. Increase the individual
revision for any profile change, including display text. A label change can
preserve an existing grant. Changing the authority, source, scope, status or
operation requires reevaluation by the host. Recover a withdrawal with a
higher revision after review. Never replace an old snapshot.

A schema 2 snapshot must include at least one action table. Keep existing
v1 reads alongside new tables as needed. To upgrade a service in place,
preserve its ID, raise its profile revision and review the replacement ZIP
and grants. Once promoted, neither the snapshot nor an individual table
can revert to v1, even under a higher revision. To turn off a table, retain
the table with a higher revision and a disabled or withdrawn status.
A v1-only reader must reject an unsupported snapshot. Confirm host support
before migration and plan for old clients' verified caches to expire.

For an action table, review every operation, its callers, allowed uses and
minimal scopes against the registered provider. Match each active profile
against the exact official package. The ZIP must require Aides 0.8.3 or
later for these services. Generic operations use `oauth.v2.ID` and the
signed table fixes request and response shapes. For `native: true`,
only an approved adapter ID is valid. The signed actions carry no HTTP
routes. Package matching cannot prove a particular host implements those
operations. Verify the host's compiled routes, client approval, provider
origin and grants separately in the target environment.

For a separately authorized protected build, use `signedOAuth` in
[oauth.mts](oauth.mts). Supply reviewed payload bytes, the protected signer
and an object with the last audited `previous` envelope, verified current v2
`catalog` envelope and a `packages` Map from catalog package path to exact ZIP
bytes. Bootstrap accepts revision 1 only. Pin the published heads out of band
and require each to match its immutable archive. Use the default reviewed
registration list. For each active profile the signer verifies registration,
catalog signature and lifetime, withdrawal floor, repository and owner IDs,
reconstructed ZIP projection and the exact connector reference. An inactive
profile still requires registration and can be withdrawn without a live ZIP.
A signed declaration does not grant an account or approve a binding.

Keep OAuth review and pointer management separate from ordinary package
releases. Apply the same conditional writes and public read-back as for
catalogs, using `oauth/v1/snapshots/REVISION.json` for immutable history.
No workflow here writes those objects. The protected publisher and storage
allowlist require a separate rollout before production use.

### Exercise the OAuth mirror offline

Use only synthetic data. The mirror command ignores production credentials.
It uses a new in-memory Ed25519 key per invocation and exports only the
public key. The sample has a dedicated connector. For an end-to-end test,
use your validated component with its native View and matching reviewed
test profile and source in the last command.

~~~sh
demo=$(mktemp -d)
mkdir -p "$demo/component/connectors"
cp conformance/oauth/current/component.json "$demo/component/"
cp conformance/oauth/connector.json "$demo/component/connectors/demo.json"
node cli/index.mts package "$demo/component" "$demo/dist"
node cli/index.mts verify "$demo/dist/demo-1.0.0.zip" "$demo/dist/demo-1.0.0.zip.sha256"
node registry/oauth-mirror.mts conformance/oauth/payload.json conformance/oauth/source.json "$demo/dist/demo-1.0.0.zip" "$demo/mirror" --series
~~~

Repeat with the v2 [action fixture](../conformance/oauth/v2/payload.json)
using a new directory and the same separate source record.

~~~sh
demo=$(mktemp -d)
mkdir -p "$demo/component/connectors"
cp conformance/oauth/v2/current/component.json "$demo/component/"
cp conformance/oauth/v2/connector.json "$demo/component/connectors/demo.json"
node cli/index.mts package "$demo/component" "$demo/dist"
node cli/index.mts verify "$demo/dist/demo-1.0.0.zip" "$demo/dist/demo-1.0.0.zip.sha256"
node cli/index.mts oauth conformance/oauth/v2/payload.json "$demo/dist/demo-1.0.0.zip" conformance/oauth/source.json
node registry/oauth-mirror.mts conformance/oauth/v2/payload.json conformance/oauth/source.json "$demo/dist/demo-1.0.0.zip" "$demo/mirror" --series
~~~

The input must have one active service and both revisions set to 1. The
source contains id, category and repositoryID. Optional repository and
ownerID must agree. The mirror sets a fresh seven-day validity period and
uses the ZIP digest as a synthetic commit identifier. Choose a new output
directory. Pin the generated keys.json only in your isolated test harness.
Feed the harness local bytes for v2/index.json, packages/ and
oauth/v1/index.json at the normal registry paths. Never trust a downloaded
key or copy these files to a production workspace.

With `--series`, deliver oauth/v1/snapshots/1.json through 5.json as the
OAuth pointer one at a time. Verify initial access, a display-only update,
a simulated change to one provider scope, withdrawal and a reviewed
restoration. Revision 3 remaps `read` for v1 or the first action’s first
scope for v2. It picks the first unused value among `items.summary`,
`items.preview`, `items.preview1` and so on. Other mappings and action
rules stay intact. The synthetic provider must enforce the changed scope.
A native adapter can reject the new mapping. Restoration still
requires a valid new authorization. Run
`node --test cli/test/oauth-*.test.mts` for offline contract, signature
and mirror checks. The production verifier rejects all mirror credentials.
