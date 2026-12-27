# Develop an Aides component

For a repository with tests, documentation and CI, follow the
[project creation guide](publication.md#create-a-project). It covers the
template, `create`, GitHub About, translated README sections and version
notes. For a package alone, start locally with Node.js 24.12+ and no
package manager. Run these commands from this tools repository with an
unused demo directory.

~~~sh
node cli/index.mts init demo my-demo
node cli/index.mts add demo connector documents
node cli/index.mts add demo view overview
node cli/index.mts inspect demo demo-types.d.ts
node cli/index.mts validate demo --json
node cli/index.mts test demo
node cli/index.mts migrate demo 1
node cli/index.mts package demo
node cli/index.mts verify dist/my-demo-1.0.0.zip dist/my-demo-1.0.0.zip.sha256
~~~

The manifest and publishable files live directly under demo. The default directory is component/. Replace the starter Skill, labels and fixture for your own project. The CLI checks existing files before adding entries. Commit local changes before scaffolding. Version 1 is the first public format, so migrate validates version 1 without changing files. It fails for unsupported targets. Keep any user data migration separate and exercise copy, validation, interruption, revision conflict and rollback in an isolated workspace.

## Add or migrate connectors

`add demo connector documents` creates `demo/connectors/documents.json`.
The command updates `connectors[].entry` and raises `minAidesVersion` to
0.8.6 if necessary. A package without connectors has no such requirement.
Keep the entry type `connector` and dependencies such as `connector:documents`.

For a legacy project, follow the [connector path rules](../specifications/v1/README.md#connector-paths)
before running `add` or `package`. The `migrate` command validates a v1
package and leaves the directory in place.

1. Validate the existing source. Stop if the destination already exists.
   Move the entire `component/connector/` tree to `component/connectors/`.
2. In the same change, update every `connectors[].entry` and JavaScript
   `execution.script` relative to the package root, for example
   `connectors/documents.json` and `connectors/scripts/list.js`. Update
   tests and generators too. Keep IDs, bindings and permissions unchanged.
3. Require at least 0.8.6 in `component.json`, retaining any higher minimum.
   Run `validate`, `test`, `package` and `verify` on the new source and ZIP.
   Check the [workflow revision](publication.md#verify-the-workflow-callers)
   before tagging a new release.

Keep published archives and installed copies intact. The CLI can validate
legacy sources and verify old ZIPs at their original paths. It rejects
mixed directories and refuses to build a new ZIP from a legacy source.

## Add or migrate Widgets

Start with a current tools checkout and an unused directory. Run these
commands from the tools root. For a generated project use its existing
`component/` instead of initializing a demo.

~~~sh
node cli/index.mts init widget-demo counter
node cli/index.mts add widget-demo widget total
node cli/index.mts inspect widget-demo
node cli/index.mts locales widget-demo
node cli/index.mts test widget-demo
node cli/index.mts package widget-demo widget-dist
zip=widget-dist/counter-1.0.0.zip
node cli/index.mts verify "$zip" "$zip.sha256"
node cli/check-widgets.mts widget-demo "$zip"
~~~

The new page uses presentation 4, an initial `medium` size and
[Widget presentation 1](../specifications/v1/README.md#widget-presentation-1).
Each declared `widgets[].entry` must appear in `inspect`'s `widgetPages`.
Check for `hostRequirements.widgetPresentation` equal to 1 on the package
and matching support on both peers. This display marker grants no access.

For an existing component, keep every entry ID, binding, target, source,
caller, refresh rule and chat declaration. Validate the original directory
and verify the issued ZIP. In the new source, migrate
[connector paths](#add-or-migrate-connectors) where applicable. Give each
Widget an explicit initial size and the versioned presentation, keeping
page version 3 or 4. Require stable `minAidesVersion` 0.8.6 or higher and
preserve any higher minimum. Legacy sources remain readable. The current
`add`, `package` and `publication check` commands reject even one legacy
Widget. Preserve released bytes and use a new version for distribution.

Replace starter messages with a representative synthetic example for
each source, including specialized and text-only Widgets. For example,
show a fictitious meeting and its time, or a signed amount with currency.
Use one to six rows with argument-free `@l10n:` keys for title, value and
optional detail. The host controls geometry and shows up to 1, 3 and 6
rows in small (1 × 1), medium (2 × 1) and large (2 × 2). Keep essential
signs, units and time in the first row. Never use actual data, file paths,
URLs, expressions or calls. Do not add an operation to populate a sample.

### Check the final Widget package

The [offline preflight](../cli/check-widgets.mts) compares canonical bytes
with the source, checks all declared Widgets in publication mode and reports
sample row counts at each size. It requires English. Append one or more
language tags to require complete sample translations for those languages.
Other messages keep normal fallback. For example, run the bilingual check
on the [Observations](../examples/observations/widgets/total.json) example.

~~~sh
node cli/index.mts package examples/observations widget-dist
zip=widget-dist/observations-1.0.2.zip
node cli/index.mts verify "$zip" "$zip.sha256"
node cli/check-widgets.mts examples/observations "$zip" zh-Hans
node --test cli/test/widget-*.test.mts cli/test/workflow.test.mts
~~~

Static checks cannot validate appearance, grant behavior or service access.
Set `AIDES_DESKTOP` to a matching isolated debug executable. Repeat the
following for every actual entry. Close each preview to advance.

~~~sh
(
  for language in en zh-Hans; do
    for size in small medium large; do
      for state in normal empty error denied; do
        node cli/index.mts preview examples/observations widgets/total.json "$state" - "$language" --size "$size" || exit 1
      done
    done
  done
)
~~~

Check long labels, large type, contrast, offline behavior and stable frames.
Gallery samples must never start a session, timer, request or action or read
a private cache. Keep optional developer fixtures outside the ZIP. Existing
preview calls without `--size` remain supported. Check the actual panel with
[an isolated installation](#reproduce-an-isolated-installation), then revoke
access and verify that missing data never becomes a sample reading. Test
upgrades with existing layouts, hidden entries, older peers and user sizes.

## Add a chat entry

Use a new View to offer an explicit way to open the component from Chat.
The generated entry has no data source or action. It reuses the localized
View title. The command raises the minimum host to 0.8.3 when necessary.
Omit `--chat-entry` to keep the ordinary View template.

~~~sh
node cli/index.mts add demo view panel --chat-entry
node cli/index.mts inspect demo
node cli/index.mts locales demo
node cli/index.mts test demo
~~~

Check `chatPages` and `hostRequirements.chatSummary` in the inspection output.
This display capability grants no operation access. For a result summary,
review the [page contract](../specifications/v1/README.md#chat-summaries) and
[offline package cases](../conformance/chat-summary.json). Select scalar
fields from an existing Agent result. Keep the caller list unchanged.
A Widget entry requires its own target View. Test both the accepted ZIP
and a rejected field before requesting a new package version.

### Type and test a result summary

The [reading list demo](../conformance/chat/demo.mts) builds a bilingual
View and an entry-only Widget. Its View shows book titles and page counts
from an approved `local.list` receipt. The optional `show` action starts
a separate View read only when the user requests it. Remove `action` for
a display-only summary. A second, Agent-only operation returns a temporary
count. The Widget opens the existing View without receiving either grant.

Use [`NativePage<'view'>` or `NativePage<'widget'>`](../sdk/typescript/index.d.ts)
to check a complete page. Use [`ChatPresentation`](../sdk/typescript/chat.d.ts)
to type just the `chat` array. For example, a read-only selection is

~~~ts
import type {ChatPresentation} from './sdk/typescript/index.d.ts'

const chat = [
  {mode:'summary',connector:'local',operation:'list',layout:'table',
   fields:['items.title','items.pages']}
] as const satisfies ChatPresentation<'view'>
~~~

The types check mode, layout, array lengths, action placement and Widget
entry targets. Run the CLI on the final JSON to check unique sources,
identifiers, dependencies, valid output paths and sensitive formats.
Only the host checks live grants, record versions and receipt expiry.
Never place credentials, raw results, scripts or fallback text in `chat`.

Run these commands from the tools root. The first command requires a
local TypeScript compiler. The demo and package checks use only Node.js.

~~~sh
tsc --strict --noEmit --module nodenext conformance/chat/types.mts conformance/chat/demo.mts
work=$(mktemp -d)
node conformance/chat/write.mts "$work/demo"
node cli/index.mts inspect "$work/demo"
node cli/index.mts locales "$work/demo"
node cli/index.mts test "$work/demo" conformance/chat/cases.json
node cli/index.mts package "$work/demo" "$work"
zip="$work/demo-chat-1.0.0.zip"
node cli/index.mts verify "$zip" "$zip.sha256"
node --test cli/test/chat-*.test.mts
~~~

With a matching [isolated debug server](#reproduce-an-isolated-installation),
run `node cli/isolated.mts "$zip" conformance/chat/read.json`. This checks
a manual View read against an empty disposable dataset, then removes the
component and verifies that the dataset remains. Separately test an
authorized Agent result in Chat and revoke its grant. Reopening the reply
must hide restricted details without issuing another read.

## Check behavior

Look at [Observations](../examples/observations), an example combining a local dataset with a synthetic HTTP GET and JavaScript. The static contract tests examine declared callers and fixed inputs and outputs. The mock host exercises handler behavior, revocation, stale revisions and failure cases in trusted tests. None of these checks contact a service.

~~~sh
node cli/index.mts test examples/observations docs/cases.json
node --test cli/test/*.test.mts
~~~

Use [runtime types](../sdk/typescript/index.d.ts) to type scripts and [the mock SDK](../sdk/testing/index.mts) to provide fixed handlers and a live permission predicate. See [the SDK tests](../cli/test/sdk.test.mts). Keep fixtures outside the package. The reusable check runs every regular
file matching `test/fixtures/contracts*.json`, including `contracts.json` and
split suites such as `contracts-transport.json`. This step is optional for
projects without fixtures. Symlinks are rejected. Never pass unreviewed component scripts to Node.js, the mocks or a shell. Use the host's restricted runner for behavioral testing of untrusted code. A static contract check cannot predict the result of a live authorization check.

The reusable check requires at least one project test file. From the project
root, set AIDES_COMPONENT_CLI to the absolute CLI path and run
`node --test 'test/**/*.test.{js,mjs,cjs,ts,mts,cts}'` with Node 24. This covers
the test directory and its subdirectories. Import helpers from test files.
Keep manual host exercises such as `test/isolated.mjs` outside that pattern
and run them separately with the verified ZIP and disposable debug server.

To render through SwiftUI, set AIDES_DESKTOP to the absolute path of a locally built AidesDesktop debug executable. Preview loads the specified page plus your optional fixture and waits until the preview exits. Try all four states in an isolated session.

~~~sh
node cli/index.mts preview examples/observations views/history.json normal docs/preview.json
node cli/index.mts preview examples/observations views/history.json empty
node cli/index.mts preview examples/observations views/history.json error
node cli/index.mts preview examples/observations views/history.json denied
~~~

Commands return exit status 0 on success or 1 on error. Add --json to emit a single JSON line. On error, inspect code, field and message on stderr. Inspect reports capability requests, not grants. Package writes a ZIP and SHA-256 sidecar in dist/ or the selected directory. Verify reopens the ZIP without extracting it, checks the optional sidecar, then verifies the canonical container, declarations and references. Compare against [the portable cases](../conformance).

## Exercise native controls offline

Read the [control contract](../specifications/v1/README.md#maps-plots-formulas-and-sliders).
Run the trusted [demo generator](../conformance/controls/demo.mts) from
the tools root. Keep fixtures and generator code outside the package.

~~~sh
work=$(mktemp -d)
for kind in map plot; do
  node conformance/controls/demo.mts "$kind" "$work/$kind"
  node cli/index.mts inspect "$work/$kind"
  node cli/index.mts package "$work/$kind" "$work/dist"
  zip="$work/dist/demo-$kind-1.0.0.zip"
  node cli/index.mts verify "$zip" "$zip.sha256"
done
node --test cli/test/apple-controls-*.test.mts
~~~

Inspect should report `apple:1` on the map and `plotView:1` on the plot.
The map example has no startup request. Its five actions require a
device-bound service in a real installation. The plot example needs
only its local read script. Check the SDK's `validSlider`, `validFormula`,
`validPlot`, `validMapInput` and `validMapOutput` helpers against your
synthetic data. The CLI checks action and source references on the
verified package and validates projection fields in supplied test cases.

Set AIDES_DESKTOP to a compatible, isolated debug executable. For
`normal` previews, key each response by the page action or source ID.
The map preview is offline and shows no live map or location. The
plot preview accepts a bounded response with data and a formula.
Neither preview invokes the service or script.

~~~sh
for mode in normal empty denied error; do
  node cli/index.mts preview "$work/map" views/map.json "$mode" - en
  node cli/index.mts preview "$work/plot" views/plot.json "$mode" conformance/controls/preview.json en
done
~~~

For [isolated installation](#reproduce-an-isolated-installation), use
a debug server and adjacent runner with the corresponding capabilities.
The second command exercises the local read. The helper permits a pure
read script without a dataset only when it has no child reads, proposal,
resources or connections. It never grants a real location or account.

~~~sh
node cli/isolated.mts "$work/dist/demo-map-1.0.0.zip"
node cli/isolated.mts "$work/dist/demo-plot-1.0.0.zip" conformance/controls/read.json
~~~

## Make a required field optional

Start with a validated definition from the prior package. The
[build-time SDK helper](../sdk/testing/migration.mts) returns an adjacent
dataset declaration for an [optional field migration](../specifications/v1/README.md#dataset-migrations).
Run this example in the tools repository.

~~~sh
node --input-type=module <<'END'
import assert from 'node:assert/strict'
import samples from './conformance/dataset-migration.json' with {type:'json'}
import {optionalDataset} from './sdk/testing/migration.mts'
const next = optionalDataset(samples.previous, 'rows', ['source', 'revision'])
assert.deepEqual(next, samples.target)
END
node --test cli/test/migration.test.mts
~~~

Put the returned definition in the connector's `datasets` array. Keep
manifest `schemaVersion` at 1. Optional fields require host 0.8.1.
[New connector packages](#add-or-migrate-connectors) require at least 0.8.6.
Run validate, package and verify. In an isolated workspace, create records
under the old declaration, upgrade the package and preview the migration.
Cancel once and check the original records. Preview again, confirm and check
that previous values survive and new rows can omit only the intended fields.
A missing source cannot authorize a read. Keep your generator and test data
outside the package.

## Release checklist

1. Pin [all shared workflow references](publication.md#verify-the-workflow-callers) to one reviewed commit. Dependabot updates are proposals. Review them and rerun project tests. The checks run with read-only permissions and without release credentials.
   For Widgets, run the [archive and native checks](#check-the-final-widget-package)
   for every entry, including the required sample languages. Confirm that
   publication checks reject a missing declaration in a disposable copy.
2. [Check the release notes](publication.md#check-a-version) against the manifest version. Review GitHub About, the user examples, minimum host version, license notices, new capabilities, data retention and semantic version. Test the verified ZIP in an isolated Aides workspace. Install, enable, revoke, remove, reinstall and inspect retained data. Test account selection, migration and conflicts wherever applicable.
3. Once authorized, use a protected vX.Y.Z tag matching the manifest. For an independent GitHub release, the publishing job starts fresh and builds without project test code running with publish credentials. It creates a draft, uploads the ZIP and checksum, downloads and compares both files, then publishes. Inspect interrupted drafts manually. Never overwrite published assets.
4. Inside Aides-Project, tag checks use read-only access. Follow the
   [first listing review](publication.md#request-the-first-official-listing).
   The [central publisher](../registry/README.md) verifies registered
   origins and tags on protected main and delivers canonical packages
   through a [signed catalog](../specifications/registry/v2/README.md).
   Keep signing and bucket credentials out of component repositories.
   Forks and independent repositories retain their own GitHub releases
   or local ZIPs and need no registration.
5. [Verify the public history](publication.md#verify-public-history) after
   publication. An official GitHub Release serves readers and subscribers.
   Only the signed catalog enables installation in production.
   [Check the automated record](publication.md#verify-official-release-records) against the existing tag.

## Add a language offline

Run these commands on a new component. The scaffold keeps existing messages
when adding a second page. Use an English display name and review each source
string. A validator can check completeness and argument names. A bilingual
reviewer should verify meaning and readability.

~~~sh
node cli/index.mts init demo-localized example
node cli/index.mts add demo-localized view overview
node cli/index.mts add demo-localized widget summary
node cli/index.mts locales demo-localized --json
node cli/index.mts preview demo-localized views/overview.json normal - en
node cli/index.mts preview demo-localized widgets/summary.json empty - fr-CA
~~~

Set AIDES_DESKTOP as described above. Replace the dash with a fixture path
when needed. Add a partial locales/fr.json file, then run locales again to
see missing keys, unused English keys and translated counts. The same report
is returned by validate, test, package and verify. Use normal, empty, error
and denied previews before release. Verify old clients reject v3 pages and
that input values stay unchanged when switching language in General.

## Reproduce an isolated installation

Start from a clean template. Use Node 24.12 or newer and a matching debug AidesServer executable with AidesComponentRunner beside it. The developer only needs the public tools, the component repository and those binaries. The CLI does not open the installed app. From a template checkout, run the README commands first, then run

~~~sh
node .aides-tools/cli/isolated.mts dist/writing-1.0.0.zip
~~~

Set AIDES_DEBUG_SERVER to the absolute executable path. The helper verifies the adjacent checksum, creates a private data directory and model cache, starts one loopback process, pairs a disposable client and installs the final ZIP. It joins an Area, grants a Skill, removes the membership, uninstalls and stops its own process. A packaged production server refuses the import. For a dataset with one local read operation, pass a second argument pointing to a host fixture. A third argument may name the previous ZIP for an upgrade rehearsal. Use a dash for an omitted fixture. The test selects the declared entry, invokes its read through a real page and checks that data survives removal.

~~~json
{"connector":"tasks","kind":"widget","page":"due","operation":"due","input":{}}
~~~

Review the [caller matrix](../specifications/v1/README.md) and the field reported by validation. Unknown references need a same-installation dependency. A source needs a readable operation. A network read needs explicit scope and outbound permission. Use a mock service for writes, and separately review the real approval screen. Isolated preview and mock tests alone cannot verify a live grant.

## Check a host operation offline

Read the [host v1 caller and effect table](../specifications/v1/README.md#host-v1-operations).
Use the [shared fixtures](../conformance/host.json) to check a new adapter.
The optional profile contains only a static id. The CLI reports each host
capability, action, version and profile under hostOperations when inspecting
the package. Inspect the corresponding capabilities row for callers, effects,
declared destinations and requested resources. Run from the tools root.

~~~sh
node --test cli/test/eligibility.test.mts cli/test/host.test.mts
node cli/index.mts inspect path/to/component
node cli/index.mts test path/to/component path/to/test/fixtures/contracts.json
~~~

Type host descriptors with HostExecution. The SDK eligible helper checks the
operation and caller independently of the manifest. The CLI resolves references,
checks the minimum version and validates the canonical ZIP. Always repeat
the request against the intended handler in an isolated host and test grant
revocation. A successful mock cannot establish live access or authorize
another device.

### Declare a Git summary for a Widget

Use [the Git action table](../specifications/v1/README.md#host-v1-operations)
and [repository selection rules](../specifications/v1/README.md#selected-git-repository).
This single-directory example declares a connector. Refer to its operation
from the Widget's dataSources and require this connector on the Widget entry.

~~~json
{"resources":[{"id":"repository","type":"directory"}],
 "operations":[{"id":"summary","name":"Repository summary",
   "input":{"type":"object","additionalProperties":false},
   "output":{"type":"object","properties":{"repository":{"type":"string"},"branch":{"type":"string"},"count":{"type":"integer","minimum":0}},
     "required":["repository","branch","count"],"additionalProperties":false},
   "resources":["repository"],"availability":["widget"],"effects":["read"],
   "execution":{"adapter":"host","version":1,"capability":"command","profile":{"id":"git"},"action":"summary"}}]}
~~~

Run `node --test cli/test/host.test.mts` to check the shared declarations
and automatic page loads. In an isolated workspace, use a disposable
repository and confirm the Widget needs an active binding. Check that
switching targets or revoking the directory blocks future reads.

## Review an account connection

For a managed service, use the [source bindings](services.md#source-bindings)
and [integration checks](services.md#review-the-integration) alongside this guide.

Start with [the connection types](../specifications/oauth/v1/README.md#choose-a-connection).
Record which component, connector, operation, caller and destination need
access. Specify the selected account and resource, the fields leaving the
workspace, the result shown to the user and any retained copies. For a
write, identify the exact approval and how the host can confirm delivery.

- For a [standard View read](#check-a-standard-oauth-reference), compare the
  ZIP with an independently obtained profile and source. The test below
  uses synthetic input.
- For a [v2 action table](#check-an-action-table-offline), compare every
  exposed action with the separate snapshot. Review caller, scope and use
  independently. A native action also requires a compiled route.
- For a [dedicated service](../specifications/oauth/v1/README.md#dedicated-services),
  use the host's exact connector and a build approved for that service,
  purpose and environment. Never bundle client registration files. Running
  `oauth` on a standard fixture cannot qualify a dedicated adapter.
- For manual credentials, use native setup only. For example, limit a Notion
  connection to shared pages, bind WebDAV to an HTTPS root and grant mail
  receipt and submission separately. Keep application passwords out of
  package fields. Do not route a reserved provider through generic mail.

Use a disposable workspace. Verify denial before login, then bind the
smallest read on one Area. Repeat with a second installation, a second
account and an ungranted caller. Verify each needs its own grant.
Test a paired device interruption, a stale callback, renewal with reduced
permissions, pause, reconnect and disconnect. Check that a pending approval
cannot follow an account switch. Distinguish a denied request from an empty
result and uncertain delivery from an ordinary error. Verify retained data
and required cleanup after removal. Record mock results, isolated host
behavior and approved live tests separately.

## Check a standard OAuth reference

Start with the [OAuth v1 contract](../specifications/oauth/v1/README.md).
From the tools root, create a temporary connector-only test component.
The snapshot and the independently supplied source record stay outside it.

~~~sh
work=$(mktemp -d "${TMPDIR:-/tmp}/aides-oauth.XXXXXXXX")
mkdir -p "$work/component/connectors"
cp conformance/oauth/current/component.json "$work/component/"
cp conformance/oauth/connector.json "$work/component/connectors/demo.json"
node cli/index.mts oauth conformance/oauth/payload.json
node cli/index.mts inspect "$work/component"
node cli/index.mts validate "$work/component"
node cli/index.mts oauth conformance/oauth/payload.json "$work/component" conformance/oauth/source.json
node cli/index.mts package "$work/component" "$work/dist"
node cli/index.mts verify "$work/dist/demo-1.0.0.zip" "$work/dist/demo-1.0.0.zip.sha256"
node cli/index.mts oauth conformance/oauth/payload.json "$work/dist/demo-1.0.0.zip" conformance/oauth/source.json --json
node --test cli/test/oauth-*.test.mts
~~~

The ordinary package commands check the dedicated connector shape.
The oauth command accepts an unsigned payload and optionally matches every
OAuth reference in a directory or canonical ZIP. Supply repository,
repositoryID and ownerID from the independently reviewed registration as
shown in [source.json](../conformance/oauth/source.json). An optional id
must also match the manifest. The command checks structure offline and can
inspect expired or withdrawn records for debugging. It cannot authenticate
the source, verify the signature or grant access.

Use [the testing SDK](../sdk/testing/index.mts) to exercise the View read
without any network access. `calls` records dispatches, even if
access is revoked before a result returns.
The mock takes a fixed projection and a simulated grant. It cannot verify
a signature, establish provider identity or approve a real operation.

~~~sh
node --input-type=module <<'END'
import assert from 'node:assert/strict'
import {mockOAuthRead} from './sdk/testing/index.mts'
import connector from './conformance/oauth/connector.json' with {type:'json'}
let active = true
const service = mockOAuthRead(connector, {
  entry: 'demo', origin: 'https://api.example.com', operation: 'items',
  projection: {title: 'Synthetic'}, active: () => active
})
assert.throws(() => service.read('agent', {}), /denied/)
assert.throws(() => service.read('view', {path: '/other'}), /denied/)
assert.deepEqual(service.read('view', {}), {title: 'Synthetic'})
active = false
assert.throws(() => service.read('view', {}), /denied/)
assert.deepEqual(service.calls, ['items'])
END
~~~

Review the [reserved IDs and origins](../conformance/oauth/reserved.json).
Test both the connector and the profile. For example, changing the service
ID to `githubapp` must fail even with an unrelated origin. Changing only the
API origin to `https://api.github.com` must also fail.

Use the [isolated signing exercise](../registry/README.md#exercise-the-oauth-mirror-offline)
with a matching native View and synthetic provider before considering a
real integration. Verify denied access before connection and after revocation,
including with a second installation and an unregistered copy.

## Declare an Apple service

Use the [Apple v1 table](../specifications/v1/apple-routes.json) to select a
profile and operation. Read [the device and resource rules](../specifications/v1/README.md#apple-services)
before requesting access. The [dictionary example](../conformance/apple/lookup.mts)
builds a View-only declaration outside the package. The input and output
are synthetic contract fixtures. Verify handler-specific fields against
the intended host before enabling a real service.

From a trusted tools checkout, run the following offline exercise.

~~~sh
work=$(mktemp -d)
mkdir -p "$work/component/connectors"
cp conformance/apple/component.json "$work/component/"
node conformance/apple/lookup.mts > "$work/component/connectors/dictionary.json"
node cli/index.mts inspect "$work/component" "$work/types.d.ts" --json
node cli/index.mts validate "$work/component"
node cli/index.mts test "$work/component" conformance/apple/contracts.json
node cli/index.mts package "$work/component" "$work/dist"
node cli/index.mts verify "$work/dist/demo-1.0.0.zip" "$work/dist/demo-1.0.0.zip.sha256"
node --test cli/test/apple-sdk.test.mts
~~~

The [authoring helper](../sdk/testing/apple.mts) takes a profile and a
declaration with `id`, `name`, `input`, `output` and `availability`.
It derives the exact resource list, execution descriptor and effects.
The connector must also declare the Apple resource. Package only the
resulting JSON. Never include the generator or test fixtures. Inspect
the generated types for required `text` and optional integer `offset`.
The fixtures cover an exact phrase, Chinese text, a UTF-16 offset and a miss.
They also reject the obsolete `term` input and definition-only output.

Send only the selected text. Omit `offset` for the whole word or phrase.
The device checks for nonblank text of at most 256 UTF-16 units and rejects
internal control characters. An explicit zero-based offset must point inside
the original selection and cannot split a surrogate pair. Schema checks
alone cannot validate those relationships.

Display the first match as plain text with its system attribution. The
response contains `source` (always `system`), `term`, `found`, `definition`
and `truncated`. A miss returns `found: false` and an empty definition.
Suggest checking enabled dictionaries on the selected Mac. Indicate when
a definition was shortened to fit the 8,192 UTF-16 unit limit. Do not
store or forward dictionary definitions.

Use the [SDK types](../sdk/typescript/index.d.ts) to check an
`AppleOperation<'apple.dictionary'>` or a complete `HostExecution`.
With a local TypeScript compiler, check the [type examples](../conformance/apple/types.mts)
using `tsc --strict --noEmit --module nodenext --allowImportingTsExtensions conformance/apple/types.mts`.
These checks make no calls to the selected device.

For a real component, bind a native View to the same connector, declare
only the allowed action and test in an isolated workspace with synthetic
data. Confirm that no source is selected at startup. Test missing device
support, denial, revocation after review, concurrent edits and uncertain
delivery. Verify the actual target and receipt. Leave the prior offline
source available under its own binding. Changing sources always requires
an explicit choice.

For [Apple Weather](../specifications/v1/README.md#apple-weather-forecasts),
use a dedicated connector even if another provider has a `forecast` operation.
Run `node --test cli/test/apple-*.test.mts` to check both native surfaces
against the [page fixtures](../conformance/apple/weather-pages.json). The
View and Widget may explain how to select a location. Their layouts cannot
bind returned data or trigger forecast actions. On an eligible Mac verify
the native attribution and each warning link before enabling the source.

## Check Google Drive declarations offline

The [Drive contract](../specifications/v1/README.md#google-drive-services)
defines two distinct callers. Use Node.js 24.12 or later from the tools
root. This connector-only demonstration has no account access.

~~~sh
work=$(mktemp -d)
mkdir -p "$work/component/connectors"
cp conformance/drive/component.json "$work/component/"
cp conformance/drive/googledrive*.json "$work/component/connectors/"
node cli/index.mts inspect "$work/component" "$work/types.d.ts"
node cli/index.mts validate "$work/component"
node cli/index.mts test "$work/component" conformance/drive/contracts.json
node cli/index.mts package "$work/component" "$work/dist"
node cli/index.mts verify "$work/dist/demo-1.0.0.zip" "$work/dist/demo-1.0.0.zip.sha256"
node --test cli/test/drive-*.test.mts
~~~

Check `hostRequirements` for file, service and driveView at version 1.
The SDK [driveConnector](../sdk/testing/drive.mts) factory returns a new
declaration for `googledrive` or `googledriveagent`. Ship only the selected
static declarations with your package. Use the
[typed inputs](../sdk/typescript/drive.d.ts) and the generated types for
each connector. Check the offline [rejection cases](../conformance/drive/invalid.json)
before changing any contract. Regenerate the schema with
`node cli/lib/generate-drive-schema.mts` and check the matching host fixtures.

For installation testing, use the [isolated debug host](#reproduce-an-isolated-installation)
with a build supporting driveView. Leave out the optional read fixture.
The isolated helper refuses outbound operations. A successful ZIP check
cannot verify Google registration, eligibility, approval or delivery.

## Test GitHub pull details offline

Read the [inspection contract](../specifications/v1/README.md#github-pull-request-inspection).
The [synthetic read fixture](../conformance/github/inspection.json)
models an existing fine-grained PAT with discussion access only. The
[preview](../conformance/github/preview.json) shows the result. The comment
text `missing` stays literal in every language.

From the tools root, run a trusted synchronous test function. The mock
only returns supplied pages and records dispatched reads. Omit a branch
to simulate missing authority. Set `pat: true` for a PAT. A branch array
contains one response or controlled error code per page. Use `active`
to model revocation. Never load scripts from untrusted packages into
Node.js or pass a real repository, account or credential.

~~~sh
node --test cli/test/github-*.test.mts
node --input-type=module <<'END'
import assert from 'node:assert/strict'
import {mockGitHubInspection} from './sdk/testing/index.mts'
import fixture from './conformance/github/inspection.json' with {type:'json'}
const host=mockGitHubInspection(fixture.input,fixture)
const result=host.run(({resource,number,sha},{operations})=>{
  assert.throws(()=>operations.read('checks',{resource,sha,page:1,per_page:10}),{code:'patChecks'})
  return operations.read('comments',{resource,number,page:1,per_page:20})
})
assert.equal(result.items[0].body,'missing')
assert.deepEqual(host.calls.map(call=>call.id),['comments'])
END
~~~

For native preview, set `AIDES_DESKTOP` to a compatible isolated debug
executable and `GITHUB_COMPONENT` to the local component directory containing
the updated `views/pulls.json`. The fixture's optional `githubPreview`
object supplies visible `operations` and an `inspect` result. Expand the
pull request, select the inspection action and check that the discussion
and the Checks notice are visible. A read-only preview hides posting.
Repeat with an empty operations array, then with the empty, error and
denied states. These checks perform no login or service request.

~~~sh
node cli/index.mts validate "$GITHUB_COMPONENT"
node cli/index.mts locales "$GITHUB_COMPONENT"
for language in en zh-Hans; do
  for mode in normal empty error denied; do
    node cli/index.mts preview "$GITHUB_COMPONENT" views/pulls.json "$mode" conformance/github/preview.json "$language"
  done
done
~~~

### Verify GitHub bindings in an isolated workspace

Use the [GitHub connection rules](../specifications/v1/README.md#github-pull-request-inspection).
Keep synthetic data in the offline tests above. Only run the following live
checks with an approved test build, an authorized account and designated
private test repositories. Never record device codes, credentials or PR text.

1. Upgrade a fine-grained PAT binding that can read PRs and comments.
   Verify that it still uses the PAT. Confirm that denied Checks leave the
   discussion visible and that a read-only binding cannot post.
2. Connect the reviewed App explicitly through Accounts. Check the App and
   owner before approving the device request. Use one private repository
   with a test PR and a check run, plus a second private repository visible
   to the same test user but excluded from the installation. Verify the
   first repository's run and conclusion. Reject the second repository even
   when its name or ID is known. Public reads cannot validate this boundary.
3. Deny comments independently. Check that authorized runs still appear.
   Remove repository access, suspend the installation or switch accounts
   and recheck any prior selection. Verify that expired sessions cannot
   supply new results. Test cancellation and revocation separately.
4. Test posting with a simulated service unless a write is explicitly
   authorized. Change the head after review and verify that delivery stops.
   Simulate a lost response and check for one receipt and no duplicate post.

## Check an action table offline

Use the [v2 contract](../specifications/oauth/v2/README.md) for a standard
public client that needs several scoped operations. In this synthetic demo,
`items` pages through a collection and `rename` updates a selected item.
The package exposes `items` to the View and Widget even though the table
also allows an Agent. Only the View can submit `rename`. Keep a separate
confirmation and readback for the update.

Run from the tools root with Node 24.12 or later. Use a fresh directory for
the package. Keep registration and snapshot files outside it.

~~~sh
fixture=conformance/oauth/v2
work=$(mktemp -d "${TMPDIR:-/tmp}/aides-table.XXXXXXXX")
mkdir -p "$work/component/connectors"
cp "$fixture/current/component.json" "$work/component/"
cp "$fixture/connector.json" "$work/component/connectors/demo.json"
node cli/index.mts validate "$work/component"
node cli/index.mts inspect "$work/component" --json
node cli/index.mts oauth "$fixture/payload.json" "$work/component" conformance/oauth/source.json
node cli/index.mts package "$work/component" "$work/dist"
zip="$work/dist/demo-1.0.0.zip"
node cli/index.mts verify "$zip" "$zip.sha256"
node cli/index.mts oauth "$fixture/payload.json" "$zip" conformance/oauth/source.json --json
~~~

Expect `hostRequirements` to include `service: 1` and `ecosystemServices: 2`.
The two matching checks should report `check: "structure"` and one match,
`demo`. A match does not evaluate time, signatures, host registration,
provider approval or live permission.

Exercise the [SDK checks](../sdk/README.md#check-a-service-declaration)
in memory. Giving the Widget a write is invalid in the package. Giving
the Agent that same write could pass the general shape check, so also test
against the narrower reviewed table.

~~~sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseOAuthSnapshot} from './sdk/testing/index.mts'
import {hostIssue} from './sdk/testing/host.mts'
import {oauthConnectorIssue} from './sdk/testing/oauth.mts'
import {matchOAuthProfile} from './cli/lib/oauth.mts'
import {validate} from './cli/lib/validator.mts'
const fixture = name => readFileSync('conformance/oauth/v2/' + name + '.json')
const [profile] = parseOAuthSnapshot(fixture('payload')).profiles
const source = JSON.parse(readFileSync('conformance/oauth/source.json'))
const connector = JSON.parse(fixture('connector'))
const rename = connector.operations.find(op => op.id === 'rename')
const project = () => validate(new Map([
  ['component.json', fixture('current/component')],
  ['connectors/demo.json', Buffer.from(JSON.stringify(connector))]
]))
assert.equal(oauthConnectorIssue(connector, 'demo'), undefined)
assert.equal(hostIssue(rename), undefined)
matchOAuthProfile(profile, project(), source)
rename.availability = ['widget']
assert.ok(hostIssue(rename))
rename.availability = ['agent']
assert.equal(hostIssue(rename), undefined)
const wider = project()
assert.throws(() => matchOAuthProfile(profile, wider, source), {code: 'oauth'})
JS
~~~

Check [invalid declarations](../conformance/oauth/v2/invalid.json), the old
single-read connector and the separate native callback rules with
`node --test cli/test/oauth-*.test.mts sdk/test/*.test.mts`. Use
`OAuthServiceConnectorV2` for a standard action table. Narrow the parsed
profile with `'actions' in profile` and then check `profile.native` before
reading protocol-specific fields. The v1 `mockOAuthRead` helper cannot run
an action table. Follow the [isolated host walkthrough](#reproduce-an-isolated-installation)
for the verified ZIP and report host-dependent skips separately.

## Check grouped sources offline

Use [the source list](services.md#grouped-sources) to choose each entry,
then compare the [minimum host and capabilities](../specifications/v1/README.md#grouped-sources).
The [sample package](../conformance/service-groups/component) contains
three independent declarations for a static test. It has no accounts,
pages, registrations or live service permissions.

* `wikipedia.search` accepts a language and query for a public View read.
  It requires outbound permission even without sign-in.
* `asana.sections` uses the authorized connection and selected project.
  The fixture uses the synthetic resource `asana.12001.12002`. In a
  workspace, choose the reviewed client, grant the necessary read scopes
  and select the exact project in the owning Area.
* `polar.sleep` requires both a selected metric and user consent. The
  sample result is empty. The read is View-only. Keep health results and
  their summaries out of Skills, models, package Widget sources and stored
  history. The [native report](../specifications/v1/README.md#native-health-reports)
  handles temporary display on explicit request.

Run in a trusted checkout using Node.js 24.12 or later. Validate each
connector separately before running the whole package through the CLI.

~~~sh
node --input-type=module <<'JS'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {serviceGroupConnectorIssue} from './sdk/testing/index.mts'
const read = file => JSON.parse(readFileSync('conformance/service-groups/component/' + file))
for (const {id,entry} of read('component.json').connectors) {
  assert.equal(serviceGroupConnectorIssue(read(entry), id), undefined)
}
const changed = read('connectors/polar.json')
changed.operations[0].availability = ['agent']
assert.equal(serviceGroupConnectorIssue(changed, 'polar'), 'operations/0/availability')
JS

fixture=conformance/service-groups
work=$(mktemp -d)
node cli/index.mts validate "$fixture/component"
node cli/index.mts test "$fixture/component" "$fixture/contracts.json"
node cli/index.mts inspect "$fixture/component" --json > "$work/source.json"
node cli/index.mts package "$fixture/component" "$work"
zip="$work/demo-groups-1.0.0.zip"
node cli/index.mts verify "$zip" "$zip.sha256"
node cli/index.mts inspect "$zip" --json > "$work/archive.json"
diff "$work/source.json" "$work/archive.json"
node --test cli/test/service-groups*.test.mts cli/test/oauth-group-schema.test.mts sdk/test/service-groups.test.mts
~~~

Expect ten caller and projection cases, identical inspections, and
`service: 1`, `ecosystemServices: 2` and `serviceGroups: 1` together.
Repeat with a [matching isolated host](#reproduce-an-isolated-installation)
by setting `AIDES_DEBUG_SERVER` and running `node cli/isolated.mts "$zip"`.
This verifies installation and removal. Never pass an outbound operation
as a local read fixture.

For an actual package, test each reviewed operation against a controlled
provider. Revoke one source and try a stale selection from a paired client.
Confirm that no request leaves the host, cached content disappears and the
other source still works. Check approvals, actual recipients and persistence
against the [data-use limits](../specifications/v1/README.md#grouped-source-limits)
on the host. Report those observations separately from offline validation.

## Maintain the grouped route table

Update [the reviewed rows](../specifications/v1/service-group-routes.json)
only after checking the host and actual package. Keep review-only rows
such as AniList out of ordinary packages. Match each operation ID, origin,
caller, resource and effect. Never promote a local file or bookmark helper
to a remote service operation. For a new source also update host and client
negotiation, OAuth reservations and source-specific consent tests.

Run both generators in the tools root and review the resulting changes.

~~~sh
node specifications/v1/generate-service-groups.mts
node sdk/typescript/generate-service-groups.mts > sdk/typescript/service-group-routes.d.ts
node --test cli/test/service-groups*.test.mts sdk/test/service-groups.test.mts
~~~

Apply [the authoring schema](../schemas/v1/service-groups.json) with a
local Draft 2020-12 validator. Register all files from `schemas/v1`,
`schemas/oauth/v1` and `schemas/oauth/v2` by their declared IDs. Use no
network loader. Compare real connectors and [negative examples](../conformance/README.md)
with the SDK. Cross-check the bookmark dataset and actual operation
schemas together. Only an authorized host can validate a live response.
