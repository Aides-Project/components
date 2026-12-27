# Offline conformance

Use the examples/ directories as the two valid inputs. Rebuild with node cli/index.mts package examples/writing or examples/observations and compare the final archive against valid/hashes.json. Run node --test cli/test/*.test.mts from the repository root to replay the same cases used in CI.

Apply each invalid/manifest.json set object as a shallow overlay on the Writing manifest. Compare the machine-readable code and field, including the JSON Pointer fragment. Apply security/archive.json additions before encoding a package, one per case, using a byte of value 0 unless size is specified. The CLI rejects unsafe paths before insertion. The compatibility sample is an unpublished prototype with no minimum host version. Reject its installation even though it uses schemaVersion 1. Existing workspace migrations are independent.

Run node conformance/export.mts [output-directory] to materialize two valid archives, seven manifest mutations, a prototype and vectors.json with expected results and digests. The default output is dist/conformance. Pass the same bytes to each implementation and compare status, error code and field. The export command does not use the validation routine to choose its expectations.

## Connector paths

The [shared vectors](connector-paths.json) exercise
[package-wide path validation](../specifications/v1/README.md#connector-paths).
Each `files` mapping holds the exact UTF-8 **text** of each file, including
any final newline. Use each value directly, without JSON encoding it again.
Compare `valid` with acceptance by the package reader, including archive
validation. On case-insensitive filesystems test `case-collision` in memory
or in a canonical ZIP to avoid overwriting one path with the other.

The `legacy` and `none` cases preserve Observations 1.0.1 and Writing 1.0.0
respectively. Verify their canonical ZIP digests before replay. A readable
legacy archive remains ineligible as a new release.

| Case | SHA-256 |
| --- | --- |
| `legacy` | `b27ea3a424158a6965db79824d2864d3f0eea16b6754b2e7f4efc89014d577d5` |
| `none` | `11594ba753939733ad18886b40aa659e8b2a3d0ecfd8468c1dc9aba357aa1f73` |

## Host operations and services

[Host operations](host.json) contains independent cases with name, minimum,
connector and valid. Replay each historical case at `connector/demo.json` in a v1 manifest
with minAidesVersion set to minimum and a single connector entry named demo.
Check both directory and verified ZIP paths. The connector schema checks
structure, effects and callers. The package validator additionally checks
minimum version and resolves resource and connection references. Each
positive case is an authoring contract, independent of live grants, device
support or protocol handler availability.

[OAuth v1](oauth) provides a synthetic unsigned payload, independent
registration and connector-only package. Copy [the current manifest](oauth/current/component.json)
to the package root and `oauth/connector.json` to `connectors/demo.json`.
The [v2 example](oauth/v2/current/component.json) uses the same paths with
`oauth/v2/connector.json`. Keep `oauth/component.json` and
`oauth/v2/component.json` for compatibility checks at their original
minimums with the old `connector/demo.json` path. Apply each invalid.json
case separately by replacing or adding the value at the listed path.
A numeric path element selects an array index. Reject payload mutations
during parsing and connector mutations in both directory and ZIP validation.
For source mutations, reject the independent origin check. A match mutation
applies to connector.json and remains structurally valid but must fail
against the approved profile. Test each [reserved ID and origin](oauth/reserved.json)
in the profile and the connector. Check API and issuer origins independently.
Run the [offline procedure](../docs/development.md#check-a-standard-oauth-reference).

[Grouped service examples](service-groups/component) use real declaration
shapes with synthetic data. Run [the offline walkthrough](../docs/development.md#check-grouped-sources-offline)
and compare the source and verified ZIP requirements. Apply each
[invalid case](service-groups/invalid.json) to a fresh copy of
`component/connectors/ENTRY.json` using its path and replacement value.
Require rejection by the [dedicated schema](../schemas/v1/service-groups.json)
and `serviceGroupConnectorIssue`. The general host v1 validator checks a
broader range of operations. Use [caller cases](service-groups/contracts.json)
to check input, output and declared availability independently of consent.

[Bot status examples](service-groups/bot-status.json) contain independent
Discord and Telegram connectors. Apply each [negative case](service-groups/bot-invalid.json)
at the given path relative to the sole operation in a fresh copy of each
example. Both dedicated checks must reject the mutation. The approved
projection has five fields. Adding an optional message field, swapping
the resource or allowing a View must fail. These checks make no request.

[Apple host v1](apple/vectors.json) follows the host.json format above.
Replay the same connector at the listed minimum in directory, canonical ZIP
and host checks. Use [the route table](../specifications/v1/apple-routes.json)
for the complete set of caller ceilings and effects. Reordered effects and
caller subsets can be valid. The SDK checks the operation, the connector
check enforces selection scope, and the package check enforces the release
floor. A valid operation can still belong to a rejected package.

Use [the offline recipe](../docs/development.md#declare-an-apple-service)
to generate a dictionary declaration, run its [input cases](apple/contracts.json)
and verify its archive. For maintenance, regenerate TypeScript with
`node sdk/typescript/generate-apple.mts > sdk/typescript/apple-routes.d.ts`
after reviewing the table. Keep the vectors and host implementation in sync.
The SDK test compares the generated declarations and cases with the table.

## Widget presentation

The [Widget cases](widget-presentation.json) exercise
[Widget presentation 1](../specifications/v1/README.md#widget-presentation-1).
Each item in `cases` contains an entire page. The top-level `page` is a
valid starting point for additional mutations.

1. With a local JSON Schema 2020-12 validator, load `ui.json`, `component.json`
   and `shape.json` under their declared IDs without any remote loader.
   Validate the page against `ui.json#/$defs/widgetPage` for a Widget or
   `ui.json#/$defs/viewPage` for a View. Compare with `schema`. For a new
   Widget use `ui.json#/$defs/newWidgetPage`, which also requires the display
   declaration. The root schema alone cannot determine the manifest role.
2. Create a synthetic schema v1 manifest using the case's `minAidesVersion`.
   Give the entry ID `agenda`, name `Agenda` and path `widgets/agenda.json`
   or `views/agenda.json` according to `kind`. Store `page` there. Encode each
   dictionary in `locales` as UTF-8 JSON under `locales/<tag>.json`. Use the
   case's entire locale map if supplied, otherwise the top-level map. An
   empty map means no files.
3. Compare ordinary package validation with `valid` before and after ZIP
   encoding and on the host. A well-formed page can fail the host version
   or dictionary checks. Legacy acceptance remains separate from eligibility
   for a new release. Also test repeated keys on raw bytes before decoding.

~~~sh
node --test cli/test/widget-*.test.mts
~~~

## Native chat summaries

[Chat pages](chat.json) are portable structural tests for the
[chat contract](../specifications/v1/README.md#chat-summaries). For each
`id`, validate the raw `page` and compare with `valid`. Do this before
resolving messages, operations or bindings. Use a compatible minimum host
version of 0.8.3. A missing declaration is allowed. A null declaration is
invalid. The actual page schema uses JSON Schema 2020-12. Resolve `ui.json`,
`component.json` and `shape.json` by their IDs from the local
[schemas](../schemas/v1) directory without a network loader.

The [package cases](chat-summary.json) add semantic checks. Treat each
`files` object as a complete synthetic package. Encode each value as UTF-8
JSON at the matching key path. Compare `valid` with directory validation
and with validation after packing and reopening a canonical ZIP. Repeat
on the host. The test harness must keep fixtures separate from real
credentials, files and component installations.

~~~sh
node --test cli/test/chat-*.test.mts
~~~
