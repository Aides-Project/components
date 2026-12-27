# Maintaining the public tools

Read README.md, docs/development.md and specifications/v1 before changing the contract. Keep schema versions, CLI checks, offline fixtures, SDK types and documentation consistent. Use synthetic data. Do not fetch dynamic schemas or execute scripts from input packages. Preserve the read-only testing boundary and pin action revisions.

Run node --test cli/test/*.test.mts and node registry/generate.mts. Keep registry/index-v1.json frozen. Review numeric registrations, withdrawal floors and pinned checks. Read registry/README.md before changing delivery, and keep conformance/registry/vectors.json aligned with client and website tests. Signing keys and bucket access belong only in the protected registry-production environment. Build, verify and compare both examples with conformance/valid/hashes.json. For a UI change, preview all states and record which checks ran. Treat public pushes, tags and release publication as separate permissions.

For every extension verify the following seven properties.

1. A workspace with no components still supports ordinary chat.
2. Official packages use the same public contracts as independent developers.
3. Users own their data and retain it after removal.
4. One operation definition can have multiple callers. Authorize each caller separately.
5. Removing a package affects only its actual dependents.
6. The host owns permissions, credentials, persistence and native rendering. Share repeated pure calculations through the build-time SDK.
7. Unrelated chat and hidden pages do no speculative package work.

Review deferred capabilities when a concrete workflow reaches their limits. Keep the caller matrix and shared examples current. Run the isolated debug host flow against a verified final archive. Production installs require the signed official catalog.

Before creating a component or changing publication checks, read
[the authoring guide](docs/publication.md). Start from the reviewed template,
replace its sample implementation and clear sample history in new projects.
Verify GitHub About against the intended numeric identity. Preserve existing
descriptions. Editing a blank description requires separate authorization.

Check all nine README headings, translated IDs and per-version notes with
`publication check` at the project root. Run it again with `--version X.Y.Z`
before requesting a tag. Keep root documents out of component archives.
Update [format cases](conformance/publication) and all parser consumers
together. Test malformed links, older headings and translation fallback.

Follow [first registration review](registry/discovery.md) and
[protected Release reconciliation](registry/showcase.md). Discovery can
propose a candidate only. Verify public catalog evidence and the original
tag before creating any display record. Keep official tag checks read-only,
preserve human releases and never upload official ZIPs to GitHub.

## Widget changes

Follow the [Widget guide](docs/development.md#add-or-migrate-widgets).
Keep the minimal Skill starter, generated Widget test, reviewed template,
SDK, schema, shared cases and host in sync. Test the source, final ZIP,
generated project and legacy reads separately. Use complete English and
Simplified Chinese sample keys in the bilingual examples. Verify each size
and state in an isolated preview and record host checks separately from
static tests. Rehearse the [caller rotation](docs/publication.md#verify-the-workflow-callers)
without assigning an unpublished commit to any public caller.

## Managed service changes

Read [service development](docs/services.md), the
[host contract](specifications/v1/README.md#managed-services) and, when
applicable, [OAuth action tables](specifications/oauth/v2/README.md).
Maintain the following together when a reviewed route changes.

1. Compare the host profile list, minimum host and capability advertisement
   with the CLI, isolated client and SDK. Preserve schema v1 and the legacy
   single-read OAuth contract. Keep signed profile versions separate.
2. Cross-check dedicated IDs and fixed origins against host account setup,
   both issuer and API validation, schema exclusions and positive and
   negative fixtures. Exercise a near match, an old ZIP and the final ZIP.
   Cover native registration exceptions separately.
3. Check the compiled route against the package, caller matrix, exact
   operations, input keys, effects, scopes, selected resources, seven data
   uses, localized hints, template instructions and public examples.
   Never derive an approved MCP digest from discovery during execution.
4. Run the [offline exercise](docs/development.md#check-an-action-table-offline)
   and [integration tests](docs/services.md#review-the-integration). Record
   any skipped debug host checks and rerun with the matching binaries.
   Test denied uses, stale approvals, interrupted writes, revoked sessions,
   partial scans and mixed-version peers with synthetic data.

Keep registration metadata outside the archive. Record local tool revisions
in review evidence. Do not change a public workflow pin to an unpublished
commit or a floating branch. Before switching tools, verify the reviewed
revision, regenerate the template sample and rerun package and host checks.

For a [grouped source](docs/services.md#grouped-sources), run the
[offline example](docs/development.md#check-grouped-sources-offline).
Match the exact profile, origin, operation and caller against the host.
Check both negotiation markers on the source tree, verified archive,
server and paired client. Keep legacy packages compatible. A new marker
is never an executable capability or a grant.

Maintain [the connector schema](schemas/v1/service-groups.json),
[shared OAuth exclusions](conformance/oauth/reserved.json), the CLI,
SDK, [positive and negative cases](conformance/service-groups), template
and host together. Regenerate the shared Google origin constraints with
`node cli/lib/generate-drive-schema.mts` when needed. Keep the [grouped route table](specifications/v1/service-group-routes.json)
aligned with host actions, effects, selectors and callers. Regenerate both
the [Schema and SDK declarations](docs/development.md#maintain-the-grouped-route-table)
after changing a row. Test exact hosts, subdomains, both issuer and API substitutions, and each reviewed caller.
For every source, verify the seven uses separately, including restricted
derivatives, revoked grants and the unaffected sibling source. Record
actual eligibility and registration gaps outside component archives.
