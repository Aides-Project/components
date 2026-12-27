# Component Schema v1

An [installable Skill](../../examples/writing) includes component.json and a Markdown entry in skills/ID/SKILL.md with YAML name and description. Use UTF-8. At least one entry is required. Choose a unique ID per kind. References such as connector:docs stay within the installation. Release and minimum host versions follow SemVer. The short ID identifies a package within a source. Only the host assigns installation IDs and grants.

The manifest schema covers structure. The CLI additionally checks paths, references, payloads and archive bytes. Use one component directory. Store connector JSON under `connectors/`, pages in views/ and widgets/, explicitly referenced JS under `connectors/scripts/`, images under assets/ as PNG, license notices under licenses/ as .txt, and optional Skill reference Markdown files in the skill's references/ directory. Keep credentials and development files outside this directory.

Use canonical ZIP files as emitted by the CLI. Store regular files in ascending ASCII path order, mode 0100644, UTF-8 flag only, no extras, no compression, DOS date January 1, 1980 at midnight. Each path segment starts with an ASCII letter or digit, continues with letters, digits, underscores, hyphens or periods, and cannot end with a period. No case collisions or links. Maximum 240 bytes and seven segments per path, 128 files, 512 KiB per file, 4 MiB total payload and 5 MiB per archive.

Publishing requires a tag matching the manifest version with a leading v. Review permissions and data migrations, test the final package in an isolated Aides workspace, then approve publication. A SHA-256 digest verifies byte identity. The host checks permissions again at every operation.

The [repository documentation format](../../docs/publication.md) applies to
root README and changelog files and their translations. They stay outside
the archive. The repository description, user guide and public release
notes cannot declare capabilities, grant access or authorize installation.

## Connector paths

Keep `schemaVersion: 1`. For new packages and releases, use
`component/connectors/` in the source repository. Paths inside the archive
start at the contents of `component/`. Set `minAidesVersion` to at least
**0.8.6** when using this directory. Keep a higher existing requirement.
Build metadata such as `0.8.6+build` is allowed. The prerelease
`0.8.6-rc.1` is too early.

| Field | New package | Legacy package |
| --- | --- | --- |
| `connectors[].entry` | `connectors/station.json` | `connector/station.json` |
| JavaScript `execution.script` | `connectors/scripts/compare.js` | `connector/scripts/compare.js` |
| Dependency | `connector:station` | `connector:station` |

The [connector schema](../../schemas/v1/connector.json) recognizes both
script spellings for compatibility. Validate the entire package before
using either. Determine one directory from all connector entries and
the actual files. Require an exact match for each path, including case.
All scripts must be under that directory's `scripts/` subtree. Multiple
operations may reference the same script. Each entry needs a distinct file.

Reject mixed directories, cross-directory scripts, duplicate entries,
missing or undeclared files, path collisions and links. Never try the
other directory on failure. Report the offending path and declaration.
A package without connectors uses neither directory and inherits no
version requirement from this rule. All ordinary archive limits apply.
Replay the [shared package cases](../../conformance/connector-paths.json)
through the CLI and host.

Before adding to a legacy source tree, check for conflicts, move the
entire directory and update every entry and script reference together.
Preserve connector IDs, operation IDs, dependencies and binding identity.
Revalidate both the source and the final archive before a new release.
The rename grants no permission and skips no upgrade review.

Read, preview, install, run and restore existing packages at their original
paths. Verify their original bytes and signatures. Never rewrite an
installed copy, a signed archive or a published version. Keep the previous
compatible package when an update requires a newer host or fails validation.

## Declarations and data

[Manifest](../../schemas/v1/component.json) entries have stable lowercase IDs, paths and display names. Skills can take the latter from their front matter. Use plain single-line name and description fields in a UTF-8 SKILL.md up to 32 KiB. Use a separate references/ directory for source material. Declare required and optional dependencies explicitly. Adding a dependency cannot install or grant another package. Icons, descriptions, aliases and examples are display hints only.

[Value schemas](../../schemas/v1/shape.json) are a bounded subset of JSON Schema 2020-12. Use inline properties, items, required, additionalProperties, scalar enum values and the size and number limits in the schema. Use at most eight nested levels and 128 properties per object. Provide a default matching its schema. Avoid references and expressions. A credential or resource reference is an opaque host selection. Never use a secret as the default. Decimal strings support 24 integer digits and up to eight fractional digits. Specify scale to reduce fractional precision. JSON numbers are unsuitable for exact money.

A [Connector](../../schemas/v1/connector.json) groups typed configuration and collections. Define separate arrays for connections, resources, datasets, operations, events and automations. Member IDs are unique within each group. A binding selects an installation, entry, account, resources, scope, configuration and allowed operations. Multiple bindings may use the same connector. An existing user's dataset must be selected explicitly and may outlast every binding. Declare a positive structure version and named collections with object schemas. Each record needs a stable id. For a collection, unique lists independently unique fields and references maps a field to another collection's ID. Preserve record versions and submit writes with the dataset revision. Re-read on a conflict.

### Dataset migrations

A package upgrade can propose one adjacent dataset version. Keep the dataset
ID, collection IDs and order. Set the new dataset's `version` to the previous
version plus one. Set `migration.from` to that previous version. The host
previews the changes against the selected dataset and checks the same source
revision, package and result at confirmation. An installation alone cannot
migrate existing records. Request a fresh preview after a conflict.

Each entry in `migration.changes` names one distinct `collection`. Use 1–16
entries and 1–16 field changes in total. Every entry must change at least
one field. These are the supported declarations.

- `rename` maps an old field name to a new one. Preserve its descriptor,
  required status and constraints under the new name.
- `add` lists new fields with schema defaults. Use a string, integer, number
  or boolean and omit the format or use date, date-time or decimal. The host
  limits each encoded default to 128 bytes and the total expansion to 8 MiB.
- `optional` requires **minAidesVersion 0.8.1 or later**. Give a nonempty
  array of distinct field names. These must be exactly the fields removed
  from the previous `required` list. Keep their descriptors and existing
  values. Use the same scalar types and formats as `add`, with UUID strings
  also allowed. Exclude unique keys, reference fields and the date, time
  and zone fields in `civilTimes`.

Never change `id` or the host's record `version`. A field can participate
in only one change. Preserve all other requirements, uniqueness and reference
constraints. Omit `optional` for older hosts. Keep already signed packages
unchanged.

~~~json
{"from":1,"changes":[{"collection":"rows","optional":["source","revision"]}]}
~~~

The [example datasets](../../conformance/dataset-migration.json) preserve
source details on existing cards and allow a new card without a source.
The CLI checks the target declaration. The host also verifies the previous
schema, validates the records and applies the confirmed preview atomically.
See [the SDK exercise](../../docs/development.md#make-a-required-field-optional).

## Operations

Provide input, output, effects and availability. Choose only necessary callers from agent, view, widget, automation and script. Effects are read, create, update, delete, execute and outbound. All operation IDs and script references stay in this connector. The host can deny any call. A local query must never silently turn into a remote one. An uncertain delivery is unresolved until the host verifies it. Never resubmit it under another operation ID.

| execution.adapter | Required behavior |
| --- | --- |
| http | Supply method and an HTTPS url with a fixed origin. A single path segment such as {repo} reads the bound value first, then the named input. query and body are arrays of field names. Specify outbound plus the actual effect. GET is read-only. Use select and resultKey for result mapping. |
| storage | Choose list, summary, get, commit, delete or documents via action. Use collection except for documents. summary also needs field. Provide a revision and records for commit. delete uses id, version and revision. list accepts bounded pagination, filters and sort. |
| files | Use action read with a fixed leaf name. The host resolves the authorized directory and returns text and digest. |
| javascript | Supply a `connectors/scripts/` source path and a reads list of non-script operations enabled for the script caller. Implement synchronous main(input, sdk) returning a JSON value. |
| cli | Declare program and a fixed arguments array. Supported options are /bin/pwd with optional -P or /bin/ls with -1. Require read and execute. The host controls the directory, environment, isolation and time limit. |
| mcp | Specify a fixed HTTPS url or one approved local program leaf name under a bound directory with execute permission, a tool and its schemaDigest. Only explicitly mapped arguments may be sent. Changes in discovery cannot increase privileges. |
| browser | Supply a fixed-origin HTTPS url and navigate or submit action. Navigate requires read and outbound. Submit requires create or update plus outbound, and uses explicitly selected body fields. Sessions belong to the host. Never rely on client JavaScript or redirects. |

The host grants each script invocation a new restricted environment. Use sdk.operations.read or sdk.storage.query for a declared read. The host checks every page and call against the remaining budget. Return sdk.proposals.create(collection, records, revision) for an uncommitted proposal. Only a host-authorized operation can commit it. Use config, resources and context only for their designated purpose. Keep logs free of user data. The script in [Observations](../../examples/observations) uses two typed reads.

## Native presentation and scheduling

[Page and widget schemas](../../schemas/v1/ui.json) use the same native controls. Include a title and nonempty layout. A control's source selects a dataSources item. A control's action selects an actions item. Both reference the operation ID and optional input map. A value such as $state.name references current form state. $row.id selects a row field. Use $data.rows.revision for a known source revision and $result.records for a prior action's reviewed result. Declare emptyState and errorState. Do not embed scripts, HTML or remote images. Each page instance needs explicit binding. Selecting a record does not automatically attach it to a Chat.

Events and automation declarations name possible triggers and operations. They cannot schedule work or pay for model usage by themselves. Users must confirm a host rule specifying the binding, time zone, event or schedule, allowed arguments, budget and destination. Background work cannot reuse a Chat approval. Revocation applies to future attempts. Persisted receipts and stable trigger IDs allow the host to detect redelivery.

### Native presentation 2

Keep schemaVersion 1. Opt each page in with `"presentationVersion": 2` and require a stable minAidesVersion of at least 0.6.0. See the [example](../../conformance/presentation.json). Omit the entire extension for legacy pages. The host rejects unsupported clients before page loading, invocation or approval. Preview never invokes a service.

- `translations` maps up to 256 authored labels in English to Simplified Chinese. It only changes component UI strings. Row contents, IDs, parameters and trusted approval messages never use this map.
- On a control, `columns` maps a declared field to its label, optional format and detail visibility. Numeric decimal, currency and percent formats accept scale 0–8 and signed. Currency requires a known uppercase three-letter code. Percent displays a ratio. A unit is a localized suffix. Use unitOne alongside unit to name one item. Date is a calendar day. DateTime uses an ISO timestamp and requires UTC or local timeZone. Path and lines display plain selectable output. Raw values remain unchanged.
- A sheet groups native input and review controls behind a toolbar action. List and table children edit one selected row. A changed target resets nested form inputs. An input with an action submits on Return. A calendar createAction uses host-generated row.id, row.date and row.title. Moves retain the observed record version. A binding control displays host-supplied context.
- A result names the matching action and fields. An optional itemsKey selects the result array, and highlight names a state field used for text matching. Editing the form invalidates the result. The documents flag requests a host-controlled reference button for rows verified against the active connector's document ID and version. The user must choose each reference. Use storage action documents with explicit document and version inputs for a bounded preview. The host revalidates the selected copy and all chat permissions separately.

### Native presentation 3

The manifest stays at schemaVersion 1. Set minAidesVersion to at least 0.7.0 and
presentationVersion to 3 on each localized View or Widget. Negotiation uses the
exact page version on load, operation and approval. Legacy 1 and 2 pages retain
their existing wire format. Use a new release when migrating signed content.

English (`en`) is always the source, default and last fallback. Every package
with a v3 page includes `locales/en.json` inside component/. A Skill with no
UI needs no file. Each [dictionary](../../schemas/v1/locale.json) has one
canonical BCP 47 file name. For example, `locales/zh-Hans.json` adds Simplified
Chinese. A regional English file supplements en.json. Names and aliases are
checked with Intl.getCanonicalLocales. A manifest cannot choose a default
language. All package, path, byte, file count and nesting limits still apply.

Use `@l10n:ledger.title` to reference the flat key `ledger.title`. Keys start
with an ASCII letter and use ASCII letters, digits, hyphen or underscore in
dot-separated segments, up to 128 characters. Values are nonempty UTF-8 text
up to 8192 bytes per template. Preserve keys across English revisions. Use
separate keys for distinct meanings. Legacy per-page translations are v2 only.
Plain display strings are literals. References are valid in the following slots.

- Page title, emptyState, errorState and accessibility, action and data source
  names, and configuration property titles and descriptions. In a package
  with localized pages, connector configuration forms also resolve top-level
  property titles and descriptions as argument-free labels. Default values
  and enum members remain literal.
- Control title, accessibility and display text. Code, diff, icon identifiers,
  assets and operation arguments retain their raw values. A picker may declare
  optionLabels parallel to options. Only the label is translated.
- Column label and unit. A referenced unit formats the whole quantity using
  `{count}`. Use a plural rather than unitOne in v3.
- An optional dictionary entry named `component.name` or `component.description`
  provides metadata. Use `view.ledger.name`, `widget.balance.name` and the
  same convention for skill and connector names and descriptions. An explicit
  user alias wins. Keep the manifest's English fallback. The signed registry,
  access decisions, host warnings and approval targets stay under host control.
- Optional native UI labels use `ui.` followed by previous_week, next_week,
  today, start_date, new_event, move_event, event_title, all_day_date, cancel,
  create_event, filter, no_results, no_visible_entries or copy.
  From 0.8.1, `ui.bool.true` and `ui.bool.false` label JSON booleans in
  display columns. The strings "true" and "false" remain literal. Explicit
  option labels and dedicated Drive labels take precedence.

A text control can bind 1–16 named arguments to a single row or state field.
Names start with an ASCII letter and contain letters, digits or underscores.
Every translation and each plural form must use the same names. Braces are
reserved for complete named parameters. Substitution is single pass. Values
are data. No component scripts run during validation or preview.

~~~json
{"type":"text","text":"@l10n:ledger.entries","arguments":{"count":"$state.total","owner":"$row.name"}}
~~~

~~~json
{"ledger.entries":{"one":"{owner} has {count} entry","other":"{owner} has {count} entries"}}
~~~

Plural messages require count and other. The platform selects a CLDR cardinal
form from zero, one, two, few, many or other. A missing category uses other.
Dates, currency codes and numeric formatting follow the host's region.
Per-key selection tries the requested language tag, compatible script and base
language. The Follow Aides option also uses the remaining ordered system
preferences when the app follows System. Preserve Chinese script distinctions.
A missing translation falls back to English. The host never rewrites bindings
or replays actions on a language change. Missing English messages, duplicate
keys and tags, unsafe paths and parameter mismatches block installation.

See [offline authoring](../../docs/development.md) and the shared
[validation cases](../../conformance/localization.json).

### Native presentation 4

Keep schemaVersion 1. Set presentationVersion to 4 and minAidesVersion to
0.8.0 or later. Retain the v3 English source dictionary and per-key fallback.
The page capability is exact at load, invocation and approval. A client lacking
the required renderer must ask for an upgrade before reading data.

A page with operations binds to one connector in its installation. Declare
it in requires, or in optionalRequires when there is no required connector.
Every operation must allow the actual view or widget caller. Automatic
dataSources require read and can additionally declare outbound. They cannot
use MCP or mutation effects. The installer and CLI check literal parameters,
required fields, declared result columns, source names, action targets and
mapped fields before activation. An open shape defers unknown fields to the
host. Runtime permission and value checks still apply to every invocation.

When a data source returns an object with an `items` array, a text, stat,
badge, tag, code or diff control can display one declared top-level string,
integer, number or boolean. Use one field per control. The renderer reads
the top-level value first, then the first row if that value is absent. A
header such as a read-only reason remains visible with zero rows. Keep row
and header field names distinct to avoid an ambiguous fallback.

~~~json
[{"type":"text","source":"changes","fields":["reason"]},
 {"type":"code","source":"changes","fields":["head"]},
 {"type":"table","source":"changes","fields":["path","label"]}]
~~~

Collections, record references, picker choices and result columns still
use row fields. A header is never added to the selected row. Use
`$data.changes.head` to map an explicit source value to an action input.
See the [mixed output cases](../../conformance/page-fields.json).

Use id and title on each editor. Set required to true for mandatory values.
A list or table can contain an editor in children. Its initialField names a
field of the selected row. Changing the selection restores the appropriate
initial value. Map edited values with $state.field and preserve the observed
$row.id, $row.version and $data.rows.revision when saving an edit. Use
$new.id in a create action for one host-generated UUID per submission.
A result being reviewed is invalidated by changes to the draft.

| Type | Value or presentation |
| --- | --- |
| date, time | Local civil date YYYY-MM-DD and wall time HH:mm. Declare a separate IANA zone when a reminder or event needs one. |
| dateRange | Object with start and end civil dates in ascending order. |
| number | Finite JSON number. Set integer to true for a safe whole number. |
| decimal | Exact decimal string with up to 24 integer digits and scale 0–8. The editor accepts the local decimal separator. |
| multiline, search | Text. A search with an action submits it on Return. A search without an action refreshes its page sources. |
| picker, segmented, multiselect | Supply distinct options with parallel localized optionLabels, or a source with fields naming the string identifier and display column. A multiselect emits an array of identifiers. |
| file | Select a document already listed for this binding. Returns id and version. A pointer never grants access to bytes. |
| progress | Fraction between zero and one from source and fields. |
| badge, tag | Short localized text or a projected field. |

~~~json
{"type":"table","source":"rows","fields":["title","due"],"reference":["title","due"],
 "children":[{"type":"date","id":"editedDue","title":"@l10n:field.due","initialField":"due","required":true},
             {"type":"button","action":"edit","title":"@l10n:action.save"}]}
~~~

A list or table can offer a record to Chat by listing a nonempty subset of
displayed fields in reference. Return a stable id and a version for local rows.
The server issues bounded scalar projections only after an authorized read.
A user reviews the exact projection and timestamp before selection. Cloud
use also requires an eligible binding and explicit one-turn consent. The
host checks device, workspace, Area, installation, binding and revision again
before use. An external reference is a timestamped snapshot, never permission
to repeat the external call. Expired selections must be made again.

### Widget presentation 1

New Widgets keep the ordinary page layout and add two top-level fields,
`size` and `widgetPresentation`. Use manifest `schemaVersion: 1`, a stable
`minAidesVersion` of **0.8.6** or later and page `presentationVersion` 3 or 4.
Use the exact `widgetPresentation:1` marker on a compatible host and client.
It only identifies display support. Operations still need their original
callers, grants, selected resources and target installation.

~~~json
{
  "presentationVersion": 4,
  "title": "@l10n:agenda.title",
  "layout": [{"type":"text","text":"@l10n:agenda.week"}],
  "size": "medium",
  "widgetPresentation": {
    "version": 1,
    "variants": {
      "small": {"maxRows":1},
      "medium": {"maxRows":3},
      "large": {"maxRows":6}
    },
    "sample": {
      "rows": [
        {"title":"@l10n:sample.event","value":"@l10n:sample.time","detail":"@l10n:sample.room"}
      ]
    }
  }
}
~~~

Put the source messages in `locales/en.json`. Translate them using the
[ordinary fallback rules](#native-presentation-3). An example dictionary is

~~~json
{
  "agenda.title":"Agenda", "agenda.week":"This week",
  "sample.event":"Design review", "sample.time":"09:30–10:00", "sample.room":"Room C"
}
~~~

The initial size is a recommendation. The host uses a square cell and the
same horizontal and vertical gap. A span includes the gaps between its
cells. Row limits are positive integers. Declare all three variants, each
with only `maxRows`. Each size shows up to that many leading rows.

| Size | Cells | Highest maxRows | Priority |
| --- | --- | --- | --- |
| small | 1 × 1 | 1 | First result, unit, time and status |
| medium | 2 × 1 | 3 | Comparison or short trend |
| large | 2 × 2 | 6 | Summary with supporting rows |

The host controls positions, dimensions, typography, templates and field
selection. Keep critical signs and units in the value. The optional detail
may be omitted in compact layouts. Pass only approved visible information
to the same native presentation for live and sample rows. Live panels keep
their own data sources, specialized rendering, attribution, freshness and
permission checks. Never substitute a sample for an unavailable reading.

- The closed `sample` object contains only `rows`, an ordered array of one
  to six synthetic records. Each record has `title`, `value` and optionally
  `detail`. Each slot is an argument-free `@l10n:` reference with an ASCII
  key of at most 128 characters. The compact UTF-8 JSON for `sample` must
  fit in 4,096 bytes. Ordinary page, locale and package budgets also apply.
- Every supplied translation including English must be nonblank plain text
  of at most 256 UTF-8 bytes. Reject U+0000–001F, U+007F, braces, angle
  brackets, `://` and the prefixes `@l10n:`, `$state.`, `$row.`, `$data.`
  and `$result.`. Render as inert text. No scripts, expressions, URL or file
  access, resources, custom fields, source identifiers or actions are
  allowed in the sample. Reject duplicate keys and unknown fields or versions.
- Normal gallery previews resolve only the verified sample or a safe built-in
  legacy example. Preview empty, error and denied states in the same frame.
  Never open a session, invoke a service, trigger a timer or read private
  data, including cached results. Keep developer fixtures outside the ZIP.
  Selecting a template in another Area transfers no binding, data or grant.
- Preserve entry IDs, dependencies, layout, actions, target, chat and refresh.
  Older packages may omit the declaration and size. Read a valid saved
  layout size first, then the existing binding size, the package default and
  finally medium. Preserve existing positions, names, hidden state and grants.
  Reject unsupported new sizes. Do not rewrite signed bytes, send incompatible
  declarations to older peers or lose coordinates on a legacy write.

Authoring and publication require a presentation on every Widget. Reading
or verifying a historical ZIP remains separate. For a new release run the
[archive and native checks](../../docs/development.md#check-the-final-widget-package)
for each entry. Require every sample key in each language promised by the
project. English remains the only mandatory source language in the format.

See [page schemas](../../schemas/v1/ui.json) and
[portable checks](../../conformance/README.md#widget-presentation).

### Chat summaries

The optional `chat` array belongs at the top level of a localized View or
Widget. Keep `schemaVersion: 1`, presentation version 3 or 4 and the existing
package directories. Require `minAidesVersion` of at least **0.8.3** and
`chatSummary:1` in host capability negotiation. This marker never appears
in operation execution. Older pages omit `chat` and need no change. Use a
new version for changed package bytes. A peer missing a required capability
must keep the compatible package and use safe text for unsupported messages.

For example, a View that already requires `connector:records` can show a
small selection from the result of an authorized Agent call to `list`.
Here `edit` names an existing action on that View. Omit `action` for
read-only results. This fragment adds no initial read or write.

~~~json
{"chat":[{"mode":"summary","connector":"records","operation":"list",
          "layout":"list","fields":["items.title","items.due","items.status"],
          "action":"edit"}]}
~~~

Choose one entry or one to eight result declarations. Each source pair
(`connector`, `operation`) can occur only once per page. Every object is
closed. Omit absent properties. The host reuses page titles, empty states,
column labels, formatting and attribution when applicable. Keep all message
keys in the existing localization slots. Identifiers and result values stay
literal.

A result card can name its component and source operation with the optional
static messages `component.name` and `op.<operation>`. For example,
`op.list` labels the declared `list` operation. Use plain text without
parameters or plural forms for both names.

For a selected result field without a matching column label, the host can
use an optional `field.<leaf>` message. For example, `items.status` uses
`field.status`. If the source operation's output explicitly declares a
string enum, an optional `ui.<leaf>.<value>` message can label a choice
such as `ui.status.open`. The value must consist of ASCII letters, digits,
underscores or hyphens. Editor option labels take precedence. No argument
or plural forms are allowed in either optional label. Without a matching
label, keep the original value. Never derive a message key from free text,
an inferred collection enum or a response supplied by a service.

| Mode | Allowed use |
| --- | --- |
| `entry` | Use only `{"chat":[{"mode":"entry"}]}`. A user can open the declaring View or the Widget's required target View. No result fields, Agent grant, action or automatic read accompany this entry. |
| `summary` | Use the page's single required connector. The host may retain a revocable reference subject to source policy. Open only the same installation and authorized View binding. A Widget without a target offers no navigation. |
| `temporary` | Display an approved result for the originating device and task only. No navigation or actions. An independent Agent connector within the same installation can supply the receipt without gaining access to the page binding. |

Both result modes require `connector` and `operation` IDs from this
installation, an operation eligible for the Agent caller, `layout` and
`fields`. A View-only operation cannot supply a result. Use `entry` to
offer access to that View. A temporary declaration might select just the
name and kind of an item from a separately authorized private search.

~~~json
{"chat":[{"mode":"temporary","connector":"private-agent","operation":"find",
          "layout":"table","fields":["items.title","items.kind"]}]}
~~~

- Choose `list`, `table`, `chart`, `text` or `map`. An `apple.maps` result
  requires `temporary` mode and the `map` layout. Only that Apple host profile's
  `search`, `geocode` and `route` operations can supply this layout. The host
  renders the original map receipt with attribution until it expires.
  A layout grants no permission to fetch locations, run code or load URLs.
- Select 1–12 distinct scalar paths. Use one to three dot-separated names.
  Each name starts with an ASCII letter or underscore and contains up to
  64 ASCII letters, digits, underscores or hyphens. Follow declared object
  properties through array elements, as in `items.point.latitude`. Do not
  use indexes, wildcards or template variables.
- End on a string, number, integer or boolean in the operation output.
  Exclude formats `credential`, `resource`, `account`, `dataset`,
  `reference` and `attachment`. An open output alone declares no fields.
  Only a storage list with open output and no declared `items` may derive
  `items` rows from its selected collection schema. Explicit output
  properties always control the selection.
- Only a View summary can name an `action`. It must identify a declared
  action eligible for that View on the same connector. A user gesture
  starts the normal review path under the independent View binding.
  Preserve the selected record and collection versions, validate inputs,
  confirm effects and verify the receipt. Resolve stale state before any
  change. An unknown delivery must be reconciled before retry. Use the full
  View when inline controls cannot reproduce those checks.

The server matches a real receipt to its task, workspace, Area, project,
installation version, binding generation, account, device, operation,
authorized fields and validity period. Each access repeats the current
checks. Sources may require shorter retention or withhold fields entirely.
Showing, expanding or reopening a result never invokes the original
operation. Keep private values out of stored messages, fallback text,
model history, caches, search and export. Expiry, revocation or a binding
change must hide restricted data and controls. Attaching a record to a
new turn or using data in another surface requires separate review.

Check the [portable pages](../../conformance/chat.json) against the
[page schema](../../schemas/v1/ui.json), then run the
[package cases](../../conformance/chat-summary.json) to test cross-file
references. Only the host can check the actual grant and receipt.

## Host 0.8 component capabilities

This is a development contract. Production installations require a signed official catalog recommendation. Keep schemaVersion 1 and require minAidesVersion 0.8.0 or the higher minimum specified for a descriptor. A dataset version tracks its record structure independently. Review changes in callers, scripts, data definitions, UI, destinations and permissions before renewing a grant. Previously signed packages keep their original bytes.

### Caller eligibility

The SDK and validators share [caller vectors](../../conformance/eligibility.json) and [page cases](../../conformance/page-contract.json). These are upper bounds. An explicit caller, active installation, enabled Area, matching workspace and project, selected connector, operation, target, resource, account and unexpired grant are still required. Bind each page to a compatible connector. Both required and optional references resolve inside one installation. Automatic reads must use a declared read operation without execute or mutation effects.

| Adapter | Agent | View | Widget | Automation | Script |
| --- | --- | --- | --- | --- | --- |
| Storage | Read or propose mutation | Read or review mutation | Read | Read | Read |
| JavaScript | Read or return a proposal | Read or prepare | Read | Local read | No |
| HTTP | Scoped GET or verified write proposal | Read or approve write | GET | Opt-in projected GET | Scoped GET |
| Files | No | Fixed leaf | Read | No | Read |
| CLI | Local model proposal | Approve fixed command | No | No | No |
| Browser | No | Static navigation or reviewed submit | Navigate | No | No |
| MCP | No | Fixed verified tool | No | No | No |

Declare object input and a bounded result schema. The host validates both. A button does not grant consent to send model data elsewhere. Use explicit destination and intent for external calls. HTTP Agent operations require a declared connection, resource or fixed bound configuration. Writes require a verification id or equality map. Include read and outbound for external reads. Effectful calls pass through host policy and receipts. An unknown result stops automatic retries. Agents receive a fresh, scoped handle from capability search. Use aliases, keywords and examples for multilingual discovery, up to 32 short strings per property.

### Records, scripts and time

Use execution.slot for a named dataset or document resource. A single slot may be implicit. A manager and each reader need separate grants. Readers see only projected fields. Explicitly imported copies live in a workspace collection independently of source file grants. Prefer versioned references to copying source text into records.

List and summary support filter, where, ids, fields, sort, descending, offset, limit and revision. A where clause has field, op and value. Operators are eq, ne, lt, lte, gt, gte and contains. Use up to 500 ids or results. Read items, total, partial and revision. Restart pagination on a conflict. Use groupBy with summary to obtain groups and count, sum, average, min and max. Submit records with the observed revision and record versions. For delete send revision, id and version. Keep exact decimals as strings.

The script context supplies now, today, timeZone, locale and offsetMinutes. Use local calendar dates for day arithmetic. The [date helper](../../sdk/typescript/civil-date.mjs) is a build-time source module. Bundle only the functions you need. A dataset civilTimes entry names collection, date, time and timeZone fields. A missing time and zone denotes an all-day record. For a timed event, supply a local HH:mm and an IANA zone.

A script may read only listed operations also available to script. Every child repeats live permission checks. To request review, set execution.proposes to one Agent mutation ID on a local read script. Return a proposal object with operation and input. The host verifies its shape, resolves the actual target and asks for approval. No script can submit a write or call another installation.

### Network and scheduled delivery

For a single slash-separated resource use execution.resourceFields to name its ordered segments. Use bind for configuration keys and fixed for short constant strings. Bound names are distinct from operation inputs. Only listed query and body fields are sent. Child HTTP reads preserve parent arguments except declared pagination keys. Each is an integer query field bounded to 1 through 100. Only the compatibility decoder supplies implicit legacy path and pagination fields.

Select a subtree with select, then map output names to dotted paths including zero-based array indexes. Map errors by HTTP status to denied, limit, unavailable, conflict or failed. The host rejects redirects, strips secrets, and enforces byte and request limits. An unavailable GET may retry at most twice. Writes never retry automatically. A refresh GET must declare automation, a result map and refresh true. It requires a separate time zone, schedule, request budget and user network consent. A rule can reuse an ETag only within the same authorization. Render fetchedAt and cacheState and label stale data.

A connector may declare notices with id, slot, collection, dateField, titleField and optional timeField, zoneField and when equality filters. Enable a storage list operation with automation availability for that collection. Scheduling requires a separate record rule on the chosen receiving device. The host uses strict local time, chooses the first repeated instant, and rechecks the record version on delivery and click. A notification can be private. Denied or missed delivery is visible in automation status. Removal or pause invalidates old notification handles.

### GitHub pull request inspection

The GitHub connector uses separate grants for listing pull requests,
reading check runs, reading discussion and posting a comment. A compatible
host can run the new `inspect` script with its own grant and at least one
of the two child reads. Keep both `checks` and `comments` in `execution.reads`.
Unrelated scripts and the previous two-field inspection still require
all their declared reads. An older host may deny the whole inspection.

Use the selected repository, pull request number and head SHA unchanged.
Pass the list row's optional `headSource` value (`same`, `fork` or `unknown`)
only as a display hint. Both child operations are fixed GETs with a bound
owner and repository. Only `page` and `per_page` may vary, starting at 1.
Read at most three pages of ten checks and five pages of twenty comments.
Request both first pages before continuing either section.

Only this inspection can receive a recoverable `Error.code` from the host.
The [typed contract](../../sdk/typescript/github.d.ts) uses these values.

| Code | Meaning |
| --- | --- |
| `denied` | This branch lacks access. An ungranted read makes no request. |
| `patChecks` | The fine-grained PAT has limited Checks access. Offer a separate GitHub App connection when available. |
| `expired` | Reconnect the account. |
| `missing` | The resource may be missing or hidden. |
| `limit` | A service rate limit was reached. |
| `unavailable` | The service could not be reached. |
| `failed` | The read or response validation failed. |

The ordinary HTTP `errors` vocabulary stays unchanged. Revocation,
cancellation, an invalid request or an exhausted script budget terminates
the invocation. Never expose response bodies or exception text as errors.
Do not broaden PAT scopes to work around [the Checks limitation](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).
The [check runs endpoint](https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference)
requires the App's Checks read permission for private repositories.
The host owns authorization, account identity, installation selection,
credential renewal and the repository check. A package cannot register
this service as generic OAuth or initiate login.

Keep the official `github` component's `repository` connector, `account`
connection and `https://api.github.com` origin. Existing fine-grained PAT
bindings retain permitted pull requests, discussion and separately approved
comment writes. An upgrade must never convert them to an App binding.
To read private Checks on a compatible host, explicitly connect a reviewed
GitHub App in Accounts and select a repository for that connection.

Only approve a [device request](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app#using-the-device-flow-to-generate-a-user-access-token)
started in the native account interface. Check the App and owner there.
Keep codes out of scripts, chat and the clipboard. The host verifies the
numeric user, App, installation and repository IDs against current access.
A visible repository name, a public read or an empty OAuth scope cannot
establish private access. Recheck after a move or rename. Stop when the
installation is suspended or the repository is removed. Disconnecting
locally, [revoking user authorization](https://docs.github.com/en/apps/using-github-apps/reviewing-and-revoking-authorization-of-github-apps)
and removing the App installation are distinct actions.

Return `items`, `partial`, `checksStatus`, `commentsStatus`, `checksPages`
and `commentsPages`. Count only completed pages. Keep earlier rows when
a later page fails. A section status can be a code above, `ok`, `empty`,
`partial` or, for checks only, `forkEmpty`. Use the last value only after a
successful empty read for a known fork head in the selected repository.
Never follow a fork automatically. Hide posting when write access is absent.
For a new `post` declaration, require the selected head `sha` in the input.
Send only `body` as the comment payload. The host checks the acting account,
repository, pull request, head and text at review and delivery. Refresh and
request new approval on conflict. Reconcile uncertain delivery before
another attempt.

A localized page with an `open-pulls` source and an `inspect` action
(id and operation) mapping `number`, `sha` and `headSource` from matching
`$row` fields requires the following argument-free English labels.
Supply one key per suffix.

- `ui.kind.{Check,Comment,Checks,Comments}`
- `ui.status.{empty,forkEmpty,partial,denied,patChecks,expired,missing,limit,unavailable,failed,listPartial}`

Translate only fixed status and kind values. Preserve remote names and
text literally, including text equal to a status code. Use the
[offline examples](../../docs/development.md#test-github-pull-details-offline)
before testing with an authorized installation.

### Maps, plots, formulas and sliders

Use presentation 4 and require stable Aides 0.8.1 or later. Keep the
[English dictionary](../../conformance/controls/en.json) and localize
`title` and optional `accessibility` in the usual way. Use the closed
[control types](../../sdk/typescript/controls.d.ts) and
[offline validators](../../sdk/testing/controls.mts). A package with a
plot, formula or slider anywhere on a View or Widget requires `plotView:1`
on both peers. This display capability can never appear in execution.
Existing `chart` controls keep their original requirements.

#### Dedicated map View

Use one [map](../../conformance/controls/map.json) as the entire layout.
The node contains only `type`, `title` and optional `accessibility`.
Bind one connector with [Apple](#apple-services) operations on the
`apple.maps` profile. Require `apple:1` and a compatible renderer. Each
page reference to this profile must be an explicit action on a dedicated
map View. Omit configuration, navigation, target, refresh, size and
automatic sources. A Widget, script or ordinary button cannot request a
map operation.

Choose a nonempty subset of the following actions. Set each action's
`id` and `operation` to the name below. Include `input` even when empty.
Map each key to the same state key, such as `"query":"$state.query"`.
Initialize exactly the union of these keys to empty strings in `state`.
The host maintains actual transient selections, validates typed inputs,
and asks the user before accessing the chosen device.

| Action | Input keys | Closed response |
| --- | --- | --- |
| search, geocode | query | items with up to 10 objects containing name, address and point |
| route | from, to, mode | points with 2–256 coordinates, meters and seconds |
| locate | none | point |
| open | to | opened set to true |

A point contains only finite WGS84 `latitude` (−90 to 90) and `longitude`
(−180 to 180). Use distinct points for `from` and `to`. The mode is
`walking` or `driving`. Distance and duration are finite values from zero
through 50,000,000 each. Query and name are nonblank, up to 256 UTF-8
bytes each. An address can be empty and allows 512 UTF-8 bytes. Omit
control characters. Manual point selection does not require location
access. Opening a point in Apple Maps is a separate action. Keep
attribution and legal links visible. Never cache, export or forward the
map projection. Previews use synthetic fixtures and a placeholder.

#### Graphs and formulas

See the [page](../../conformance/controls/plot.json) and its
[synthetic result](../../conformance/controls/preview.json). The following
controls require a title and allow `accessibility` and `visibleWhen`.

* A `slider` supplies a numeric `state[id]`. Provide `id` and
  `range:[lower,upper,step]`. Span and step must each be at least 1e-9.
  Divide the span into 1–10,000 equal steps that change both endpoints
  at machine precision. Both the step count and the initial value's step
  index must be within 1e-7 of an integer. Keep the value in range.
  Changing a parameter updates the draft. Use a separate action button
  to recalculate.
* A `plot` or `formula` selects exactly one `source` or `action` by ID and
  one top-level response field in `fields`. Use an object for a graph
  and a string for a formula. Missing optional fields hide their controls.
  These controls never dispatch an action, read an items row or supply
  row input. A page supports up to four plots including nested controls.

A plot object contains `series`, an array of 1–8 objects. Each series
has a unique `name`, a `style` of `line`, `curve` or `scatter`, and a
nonempty `points` array. Supply at most 4,096 samples across all series.
A sample has `x`, `y` and optional Boolean `move`. Keep samples in drawing
order and mark the first point after a discontinuity with `move:true`.
Optional `intersections` contains up to 128 objects with only `x` and `y`.
Optional `xRange` and `yRange` are ascending pairs spanning at least 1e-9.
Optional `xLabel` and `yLabel` follow the series name rules. Use nonblank
labels of up to 80 UTF-8 bytes without control characters, directional
overrides or line separators. All numbers are finite with absolute value
at most 1e12. Omit extra fields. Compute samples and intersections in the
component. The host supplies zoom, accessible tabular values and explicit
local PNG and CSV export.

Send an unwrapped formula of up to 1,024 UTF-8 bytes. Allowed atoms include
letters, numbers, mathematical symbols, ordinary spaces and the punctuation
`+-*/=.,()[]|!:;<>′'°·…`. Use nonempty braced groups up to depth 12 and
`^` or `_` followed immediately by one atom or group. The following list
is exhaustive for backslash commands.

~~~text
\sin \cos \tan \ln \log \exp \arcsin \arccos \arctan
\pi \theta \alpha \beta \gamma \Delta \int \sum \infty
\pm \times \cdot \le \ge \ne \approx
\sqrt{a} \frac{a}{b} \left( \right)
~~~

For `\left` and `\right`, use an immediate delimiter from `()[]|`.
Only the host's limited text parser runs. Macros, file inclusion, links,
expressions for evaluation and external TeX engines are unavailable.
[Try both controls offline](../../docs/development.md#exercise-native-controls-offline).

## Host v1 operations

Use manifest schemaVersion 1, minAidesVersion 0.8.0 or later, and the existing
page and dataset versions. The [host descriptor](../../schemas/v1/host.json)
selects a capability, a fixed action and its protocol version. A profile, when
present, contains only an id of 1–64 lowercase ASCII letters, digits, dots or
hyphens starting with a letter. This identifier selects reviewed static
configuration. It cannot supply a command, URL, token, script or grant.

~~~json
{"resources":[{"id":"source","type":"directory"}],
 "operations":[{"id":"inspect","name":"Inspect selected file",
   "input":{"type":"object","properties":{"reference":{"type":"string","format":"reference","maxLength":128}},"required":["reference"],"additionalProperties":false},
   "output":{"type":"object","properties":{"size":{"type":"integer","minimum":0}},"required":["size"],"additionalProperties":false},
   "resources":["source"],"effects":["read"],"availability":["agent","view"],
   "execution":{"adapter":"host","capability":"file","action":"read","version":1}}]}
~~~

Declare object input and output using the specific handler's supported
fields. The example demonstrates a bounded contract fixture. A reference is
host-issued and scoped to the selected device, binding, item and version.
Never substitute a path, inline file bytes or an account credential. Profile
and capability availability are checked on the actual target. A valid
descriptor alone does not guarantee a handler.

| Capability | Action | Exact effects | Scope | Allowed callers |
| --- | --- | --- | --- | --- |
| file | list, read, preview | read | resource | agent, view, widget |
| file | create | create | resource | agent, view |
| file | update, move | update | resource | agent, view |
| file | delete | delete | resource | agent, view |
| format | inspect, render, transform | read | resource | agent, view, widget |
| account | status | read | connection | agent, view, widget |
| content | render | read | binding | agent, view, widget |
| sync | refresh | read, outbound | optional connection | agent, view, automation |
| service | read | read, outbound | optional connection | agent, view, widget |
| service | create, send | create, outbound | optional connection | agent, view |
| service | update | update, outbound | optional connection | agent, view |
| service | delete | delete, outbound | optional connection | agent, view |
| system | sample, ocr | read | resource | agent, view, widget |
| command | read | read, execute | resource | agent, view |
| command, profile `git` | summary | read | resource | agent, view, widget |
| command, profile `git` | status, history, branches, diff | read | resource | agent, view |
| command, profile `git` | stage, commit | update, execute | resource | agent, view |
| model | generate | execute, outbound | binding | view |
| apple (0.8.1+) | [per operation](apple-routes.json) | exact row | [selected source](#apple-services) | explicit subset of row |

Require at least one resource reference in each resource-scoped operation.
Only account, service and sync may name a connection. Endpoints always require
host authorization, including when there is no connection declaration.
Use each effect, caller and resource at most once. No host operation is a
script child. Staging a transform does not save it. Always review final
destination and effects via a separate authorized operation. The host owns
verification and receipts. Do not declare a verification override.

Aides 0.8.0 is the first stable release supporting this protocol. The client
and server exchange `hostCapabilities` maps, such as `{"file":1,"format":1}`.
Both sides must support every version in the installation's `hostRequirements`.
A version number alone cannot enable an operation. Missing and mismatched
capabilities block access even if the page renderer is compatible.

Unknown actions and unsupported versions fail closed. Ask for an upgrade
when host or client capability negotiation fails. Keep the existing
installation available if its replacement cannot be validated. Never change
the selected device, provider or model to retry. Stop on denied or revoked
authority. On conflict re-read the target. On uncertain delivery, reconcile
the host receipt before offering another attempt. A scheduled refresh needs
a separate grant. Reading a projection gives no onward access to a model.

### Selected Git repository

The seven typed Git actions require `"profile":{"id":"git"}` on execution.
The legacy `command.read` descriptor keeps its existing effect requirements.
None accepts a connection. The user grants a repository directory on the
target host. For multiple repositories, supply the selected alias as
`input.resource`. Never submit an absolute path, command line, environment
or credentials. Agent access requires a local model.

A Widget may request only `summary`, which returns the repository alias,
branch and change count. A View can also load `status`, list local
`branches`, request `history` or inspect a single repository-relative
`path` with `diff`. For history or diff, pass full commit IDs for any
`from` or `to` values. History accepts a limit from 1 to 50. The host
can withhold sensitive or oversized content.

Offer `stage` and `commit` as separate reviewed actions. Specify one
relative `path` or an explicit `paths` list of up to 32 entries. For a
commit, select all staged paths and supply a nonempty `message` of at most
2048 UTF-8 bytes. The host checks the repository and identity. If the
selection changes, refresh the status and request new approval. These
actions cannot run on page load, in a script or in the background.

### Standard OAuth references

The `oauth.ID` form selects a separately signed
[OAuth v1 profile](../oauth/v1/README.md). This narrows the service/read
row to a single dedicated View operation with an explicit connection,
a service resource, empty input and a fixed scalar projection. Run the
[registration cross-check](../../docs/development.md#check-a-standard-oauth-reference)
on the final ZIP. A profile reference alone grants no access. Consult the
[dedicated service rules](../oauth/v1/README.md#dedicated-services) before
choosing a provider. Never use the prefix to request a built-in adapter.

For `oauth.v2.ID`, follow the [action table](../oauth/v2/README.md) and
[offline checks](../../docs/development.md#check-an-action-table-offline).
A native action table references a bare host ID. Do not mix these forms in
one connector.

### Managed services

Use stable Aides 0.8.3 or later for any [managed profile](../../cli/lib/ecosystem.mts),
including an Agent variant or a standard action table. Both peers must
advertise `ecosystemServices: 2`. This marker applies to the entire
installation even if the selected page uses only local storage. Keep
host execution at version 1. Include `service: 1`, `sync: 1` and other
capabilities as used. Never put the marker in `execution.capability`.
The marker alone cannot establish that an adapter or account is available.

Use only the [reviewed source bindings](../../docs/services.md#source-bindings).
Match the compiled operation ID, profile, action, input fields and selected
resources. The host matrix above is an upper bound. An adapter may forbid
a caller or require additional scopes. Separate each service connection,
installation, Area binding and resource selection even when the user
recognizes the same account. Use the provider's stable ID and exact case.
Keep the provider and account visible when choosing between similar objects.
Shared account names, matching email addresses and identical file names
cannot authorize a transfer or imply a mirror.

The initiating client owns its pending browser callback. An authorized
paired client can manage a completed workspace connection. Device file
access and OS permissions remain on the selected resource device. Recheck
installation generation, version, caller, account, resource, effects and
purpose after approval, before dispatch and before delivery. A cross-Area
change needs the owning conversation. A direct read never grants a write.

### Grouped sources

Each [grouped source](../../docs/services.md#grouped-sources) requires
`serviceGroups: 1` **and** `ecosystemServices: 2` on both peers. Apply the
stable 0.8.3 floor even for one public query. Derive the requirements
from every host operation at installation, update and inspection. Keep
the exact executable capability and version of each operation. A package
using only grouped service reads has the following `hostRequirements`.

~~~json
{"service":1,"ecosystemServices":2,"serviceGroups":1}
~~~

Choose a row in the [grouped route table](service-group-routes.json)
by `profile` and `operation`. The profile names the **connector entry**.
The operation names its exact ID. Keep the row's adapter, action, capability,
effects and resource slot. Use a nonempty subset of callers. A null origin
omits the operation connection. A null resource omits its selector. Match
the reviewed input, response projection and user-facing surface separately.
The table describes implemented and review-only routes. It cannot indicate
live approval, eligibility, pricing or account access.

Apply [the dedicated schema](../../schemas/v1/service-groups.json) during
authoring, including the generated route constraints. The general connector
validator covers a wider host protocol. The dedicated check also verifies
caller placement and fixed origins. Use the SDK for matching the entry ID
and the CLI for whole-package validation and canonical ZIP checks.
The dedicated schema’s `$defs/requirements` checks the relevant part
of the inspection output. Never declare those fields in the manifest or
use a protocol marker as an operation. A missing or incompatible marker
prevents activation. Preserve the previous compatible installation and
request an upgrade. Old profiles, including Home Assistant, retain their
original requirements when no grouped source is present.

For negotiation and OAuth reservation, match a listed bare profile ID or
the same ID with one appended `agent`. Use an exact, case-sensitive match.
The suffix reserves a name. It cannot create a route, authorize a caller
or convert a native operation to a model read. Only `ga4agent` and
`searchconsoleagent` currently have separate grouped connector declarations.
Some other services authorize a distinct Agent operation under the bare
profile. Check the compiled operation and caller for each case.

Place each independent source in its own connector. Use the profile ID as
the entry ID. For account-based actions use that ID for the single connection
and each remote operation's `connection`. Bind the reviewed origin and
resource selector. For Wikipedia, Wikidata, The Met and the review-only
AniList declaration omit the connection and use host-routed `service/read`
with both `read` and `outbound`. AniList stays disabled in the ordinary
host and Movies & TV package pending approval.
Keep the host in control of paths, traffic, credentials and response fields.
Never accept endpoint substitutions, raw protocol text or an arbitrary
image URL in place of a reviewed selection.

Use a source-specific dependency for a View, Widget or Skill. Users can
enable, decline, disconnect and reconnect one source without activating
another. Do not infer access to another tenant, instance, region, device,
installation or product. Preserve disabled operations across reauthorization
and upgrades. Before delivery check the binding generation and each
recipient's permissions again. Discard stale results.

#### Local operations within a grouped connector

Keep at least one grouped host service or sync operation. Local storage
and file operations omit the service profile and service connection.
They cannot inherit authority from a nearby remote operation.

* For Wikipedia, Wikidata or The Met, use a local dataset with the same
  ID as the entry, version 1 and one `bookmarks` collection. Each record
  has a UUID `id`, `source` matching that entry, `language`, `title`,
  `objectID`, `revision`, `fetched`, `permalink` and `citation`. Retain
  attribution and the rights observed at fetch time. Omit article bodies,
  images and image URLs. Use `storage/list` for `saved` in a View or Widget.
  Only a View can use `save` (`storage/commit`) or `remove` (`storage/delete`).
  Require storage consent and a reviewed detail result before saving.
  Check revisions before editing, including the row version for removal.
* Nextcloud uses separate local View operations `filelist`, `digest`,
  `preview` and `save` on the `dav` selector. The server rechecks the
  temporary download handle and source on use. Saving requires both
  display and storage approval plus a separate authorized destination.

#### Bot status Widgets

Declare the [closed status read](../../conformance/service-groups/bot-status.json)
only on a linked Discord or Telegram Widget. Set `availability` to
`["widget"]` and `resources` to the single profile ID. The input has just
`resource`, fixed to that ID. The operation keeps the `service/read` effects
`read` and `outbound`. The host reads local counters without contacting the
platform. Require an active Area binding, `bot.receive` and `display`.
All other bot operations are manual View actions.

| Required field | Meaning |
| --- | --- |
| `pending` | Nonnegative count of retained undismissed messages in the current authorized bindings across all pages. Exclude pending binding requests. |
| `unknown` | Nonnegative count of uncertain deliveries to eligible targets with send permission. Zero can also mean no permission. It never proves delivery. |
| `gap` | Boolean marking possible missed events. |
| `updated` | Nonnegative integer Unix seconds for the last stream update. Zero means no update yet. |
| `status` | `connecting`, `ready`, `offline`, `conflict` or `paused`. |

The linked `bot-channels` Widget may localize these five values with
argument-free `ui.status.VALUE` labels. Keep the returned values unchanged.
Never add a message, recipient, bot identity or platform event ID to the
projection. Bind each View to its own profile and use the same ID for each
action and its operation. Keep inbox and outbox out of Widget sources.

#### Native health reports

In `health`, match each View ID to its connector, `polar` or `googlehealth`.
Use manual sources with the same ID as the operation. These declare the
available reports to the native host. Only an explicit native review can
request an authorized metric. Ordinary page sources, Skills, automation
and Widget operations cannot read the values.

Keep each Widget linked to its own connector and matching target View.
Omit actions, data sources and refresh rules. The native tile normally
shows status. A foreground user can explicitly select one authorized
metric to see a seven-day average and observed-day count through the
single matching View. Require the same Area, installation, account,
device, current revisions and consent. Clear the summary within 60 seconds
or earlier on expiry, withdrawal, account change, dismissal, lost focus
or scrolling away. No raw samples, automatic refresh, export or persistence.

### Data uses

A managed operation has up to seven independent uses. The server intersects
the provider and route limits, user consent, resource restrictions,
selection for this invocation and sensitivity. Each recipient needs its
own permission. The connector may restrict callers but cannot supply
consent, sensitivity, retention time or a trusted source.

| Use | Required for |
| --- | --- |
| `display` | Native View, Widget and presentation of Agent results |
| `localModel` | Each on-device model recipient, including a local reviewer |
| `cloudModel` | An independently eligible and approved cloud recipient |
| `storage` | Retaining a managed copy, scheduled checkpoint or approved Office export |
| `index` | Search indexing |
| `vector` | Embeddings |
| `automation` | Scheduled refresh, together with `storage` |

In the host binding editor, omitted initial `dataPurposes` defaults to
display only. An explicit empty list grants no use. If `resourcePurposes`
is present, an unlisted resource has no uses. Intersect all selected roots
for a combined read. Preserve existing denials on edit. Changing accounts
or adding operations or roots requires renewed consent for broader uses.
These settings belong to the workspace. They are never package defaults.

An Agent needs explicit connector selection, current approval, display and
each applicable model use. A local model grant cannot authorize an external
endpoint. Keep per-source restrictions with excerpts, previews, summaries,
search results, messages, exports and retries. Drop disallowed fragments
before use. For inseparable results retain every source, intersect allowed
uses and apply the earliest expiry. Recheck all sources before reuse.
Revocation, an expired source or a changed policy invalidates dependent
work. Never include credentials in a projection, log, model or fixture.

#### Grouped source limits

These limits apply before checking an individual route, consent or
provider approval. An empty intersection denies use. Every native read
requires `display`. All grouped sources exclude `index` and `vector`.
A remote account or a public URL grants no use on its own.

| Profiles | Additional uses that can be reviewed |
| --- | --- |
| `wikipedia`, `wikidata`, `met` | Explicit Agent operations can request the selected local or cloud model. A separate save of an attributed public reference can request storage. Keep the revision, credit and rights. |
| `ga4agent`, `searchconsoleagent` | Only the approved minimal comparison can go to a local model. Keep each grant separate from native access. |
| `nextcloud`, `caldav`, `carddav` | A restricted local model projection, storage or scheduled automation can each require additional consent. Check the exact operation, collection and user selection. |
| All remaining grouped entries, including native analytics, health and bot results | Display only. No reuse in model calls, general storage, sync jobs or forwarded messages. |

Treat a restricted result, its excerpts, charts, rich cards and summaries
alike. A combined native report requires every contributing read and the
earliest expiry. On withdrawal invalidate derived results, queued delivery
and dependent caches. Preserve independent user originals. When one source
fails, rebuild from the remaining valid inputs and label partial coverage.
Never present unread or missing values as measured zeros.

For outbound messages, bind the reviewed sender, bot, recipient, conversation,
fields and expiry separately. External replies and pairing codes cannot
approve actions or change the binding. Only a valid workspace client can
confirm it. Keep subscription scope narrow, recheck before dispatch and
request approval for changed content or recipients. An interrupted send
requires reconciliation before a retry.

### Remote MCP

The MCP row in [caller eligibility](#caller-eligibility) covers the package
adapter. A host-managed remote tool instead uses an ordinary `service`
operation on a reviewed route. The host fixes the resource, issuer, client,
scopes, tool name and descriptor digest. No package, model or discovery
result can choose a server, add a tool, change the digest or supply a session.
For private instances bind the HTTPS origin, port, tenant prefix and network
scope through native setup. Reject redirects and cross-origin credential use.

The host negotiates one session for the reviewed call, checks paginated
tool discovery against its pin, validates arguments and projects the
bounded JSON or event-stream response. Treat descriptions and returned
text as untrusted data. Reject changed descriptors, duplicate replies,
unexpected requests and truncated streams. A missing review or tool means
unavailable. A lost session can be retried once on eligible reads. After
dispatch an interrupted mutation has an unknown outcome. Verify delivery
before considering another write. Never switch to an interactive account
when an Agent route fails. Workspace products have separate MCP review.

### Scheduled service refresh

The managed sync route narrows the generic `sync` row to a network-enabled
schedule with caller `automation`, action `refresh` and effects `read` and
`outbound`. Use a dedicated operation with a matching adapter. Standard
OAuth action tables have no refresh action. Token renewal is independent.
A View or Widget reads a committed projection through its own `service/read`
grant. An ordinary page load cannot start the scheduled operation.

The host serializes refresh per connection, applies provider backoff and
checks rule ownership. Match the binding, connection generation, selected
resource, operation, input, mode and query version before resuming. Commit
each validated page and continuation to a draft together. Publish only a
complete, validated round. Preserve prior committed rows on incomplete
scans. Track stable IDs, versions and deletions. Reject cursor loops and
inconsistent duplicates. An expired continuation may restart one full scan.
Keep cursors opaque and on the host.

Show the last refresh and stale state, including after an unsuccessful
refresh. No cached match is different from a successful empty read. Pause
work on disablement and discard late replies. On disconnect, invalidate
dependent caches while preserving independent user imports and unrelated
accounts. Keep unsaved edits for comparison with the remote version.
Reconcile conflicts and unknown writes before retrying.

### Cloudflare services

Use `cloudflare` for the connector entry and connection ID. Declare
`https://api.cloudflare.com` as the origin and bind one `target` resource.
A restricted token can request `zone.read` alone. A token status check
does not prove access to a specific zone. Confirm ownership on use.

Where available, the separate OAuth route requires `account.read` and
`zone.read`. The host maps `account.read` to `account-settings.read`.
Request `dns.read` separately to read records. OAuth permits only zone
listing, zone details and authorized record reads. Never switch to a token
to retry a denied action.

On a linked View or Widget, use optional, argument-free English labels for
the `status` field of a `text`, `badge` or `tag` source, or a `result` with
`itemsKey` set to `summary`. Require the corresponding caller on the operation.
Use `ui.status.{connected,expired,unavailable}` for account status and
`ui.status.{ok,empty,partial,restricted,unavailable,rateLimited,accepted,verified,observed}`
for service summaries. Keep remote row values literal. An accepted request
still needs verification.

### Google Drive services

Require stable Aides 0.8.1 or later and v1 on both ends of the connection.
Each of the [two dedicated declarations](../../conformance/drive/) requires
`service:1` and the negotiation marker `driveView:1`. The marker cannot be
an execution capability. Local transfer selectors additionally require
`file:1`. A compatible renderer alone gives no access.

A OneDrive `service` operation also requires `driveView:1` when its profile
is `onedrive`, its ID is `browse`, it allows View access and it declares
integer `input.offset` and `output.next` fields. Older OneDrive packages
without this pagination contract keep their previous requirements.

The [Drive schema](../../schemas/v1/drive.json) narrows the general host
table. Use one connector per purpose with one connection. Match its entry
ID, connection ID and service profile exactly. Keep at least one service
operation. You may omit operations or edit their name, description and
aliases. Keep all other fields, including array order and both data shapes.
No Widget, script, background rule, dynamic endpoint or arbitrary MCP tool
can call either profile.

| Entry and caller | Operations | Exact effects | Required authority |
| --- | --- | --- | --- |
| `googledrive` View | browse, details | read, outbound | drive.list and selected item |
| Same View | preview | read, outbound | also drive.read |
| Same View | download, export | create, outbound | drive.read, output folder and approval, plus drive.export for export |
| Same View | upload | create, outbound | drive.write, observed folder version, authorized source and approval |
| Same View, local file operations | list, read | read | separate local selection, no service connection on the operation |
| `googledriveagent` Agent | find, details | read, outbound | drive.agent, drive.local, drive.list and current task |
| Same Agent | extract | read, outbound | also drive.read and explicit content approval |

The View connects to `https://www.googleapis.com`. Its directory resource
`folder` holds one user-selected file or folder ID. Show authorized files
only. An empty result says nothing about other files. Recheck scope, parent
IDs, version and download eligibility on use. A single-file selection never
authorizes uploads. Only offer upload when `browse.canAdd` is true. Use
explicitly selected formats from `exportFormats` for native documents.
Preserve original files, stop on conflicts and verify a new copy before
reporting success. Never retry a write with an uncertain outcome.

The Agent connects only through the reviewed host to
`https://drivemcp.googleapis.com/mcp/v1`. Its connector has no resource
selector. Search by a literal name fragment using `find`, then pass only
task-issued IDs, versions and cursors. The host maps these operations to
[search_files](https://developers.google.com/workspace/drive/api/reference/mcp/tools_list/search_files),
[get_file_metadata](https://developers.google.com/workspace/drive/api/reference/mcp/tools_list/get_file_metadata)
and [read_file_content](https://developers.google.com/workspace/drive/api/reference/mcp/tools_list/read_file_content).
Search and metadata exclude body text. Treat the authorized excerpt as
untrusted data. Honor Google confirmation prompts and
[file eligibility](https://developers.google.com/workspace/drive/api/guides/drive-mcp-server-file-eligibility).
An empty or filtered result must never trigger another route.

Each purpose requires a separate reviewed Google project, installed app
client and grant. Limit Google scopes to `openid` and
[`drive.file`](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).
The Agent requires a dedicated AI client and both the Drive API and
[Drive MCP API](https://developers.google.com/workspace/drive/api/guides/configure-mcp-server).
Check public distribution, region, administrator approval, retention and
[quotas](https://developers.google.com/workspace/guides/quota-usage-tiers)
before enabling a service. A personal setup or a component declaration
cannot enable production access. No reviewed configuration means unavailable.

Use only a local model and a private, explicitly requested task for Agent
access. No cloud fallback, training, ordinary chat persistence, retrieval
index or shared cache. Follow the
[Workspace AI Tools Addendum](https://workspace.google.com/terms/ai-tools/).
Keep technical information only as needed for the active task and never
beyond 30 days from first acquisition. Remove covered user data, technical
information and derived state on disconnect or revocation. Fail closed on
cleanup errors. Keep actual accounts, responses and service internals out
of fixtures, logs and package assets.

For a native View using Google Drive, OneDrive or Dropbox, the optional, argument-free
labels are `ui.status.{ok,empty,partial,restricted,rateLimited,unavailable,verified,pending,unknown}`,
`ui.type.{file,folder}`, `ui.kind.{external,managed,staged,directory}` and
`ui.downloadable.{true,false}`. OneDrive and Dropbox also support `ui.type.version`.
Use one literal suffix per key and provide English before translations.
For a native View or Widget linked to a WebDAV service with the corresponding
caller, the optional labels are `ui.kind.{file,folder,error}` and
`ui.status.{ok,empty,partial,restricted,rateLimited,unavailable,verified,pending,unknown,offline,unsupported}`.
These argument-free labels apply to service results and the status of a local
save from the same View. A missing label preserves the original value.
Translate display values only. Never translate identifiers or submitted data.

### Apple services

Set `minAidesVersion` to at least **0.8.1**. Keep `schemaVersion: 1`.
Require `apple: 1` in host capability negotiation independently of the
release floor and page renderer. A compatible client still needs the
selected device, service, application, entitlement and current authorization.
An incompatible client must keep the previous compatible package. Never
rewrite a signed package to add a capability.

A connector declares exactly one resource entry with the following fields.
Other resource IDs may coexist. The host binds the actual source and target
device. Select the source in host UI on an explicit user request.

~~~json
{"id":"apple","type":"resource"}
~~~

For each operation, select a row from the [Apple v1 table](apple-routes.json)
by **profile and operation**. Set the operation's `id` to the row's
`operation`. Set `execution.profile.id` to its `profile` and
`execution.action` to its `action`. Declare all and only the row's
`effects` once each, in any order. Select a nonempty subset of its
`callers` in `availability`, without duplicates. Set `resources` to
`["apple"]` and omit `connection` and `verification`. The `apple.` prefix
is reserved for this capability. Unknown routes and versions fail closed.

~~~json
{"adapter":"host","capability":"apple","version":1,"profile":{"id":"apple.dictionary"},"action":"read"}
~~~

Except for Apple Weather, a connector can retain non-Apple operations.
Each connector can select only one Apple profile. Use separate connectors if operation IDs collide or sources
need independent bindings. An Apple operation never accepts a script or
automation caller. Only a weather forecast permits a Widget. Some operations
require a user-facing View even when the data is readable. For example,
running a selected shortcut requires `execute` and `outbound`. Inspecting a
Pages document requires `read` and `execute`, so a page cannot run it as an
automatic data source. Use an explicit reviewed action.

| Profile suffix | Source boundary |
| --- | --- |
| calendar, reminders | Use the selected calendar or list. Write-only calendar access cannot read events. Keep system reminders separate from local notifications. |
| contacts, dictionary, translation | Project only selected fields or text. Language downloads and sharing selected text require separate user choices. |
| weather | Use a dedicated connector and the attributed [native forecast](#apple-weather-forecasts). |
| maps | Preserve source, attribution and legal notices. Manual locations require no current-device location grant. |
| pages, numbers, keynote | Use authorized documents and destinations. Keep edits on approved copies and verify explicit exports. |
| notes, shortcuts | Protect locked and complex notes. Bind a specific shortcut and constrain its inputs and outputs. |
| photos, music | Scope access to the authorized selection or collection. Music is limited to metadata, navigation and playlist management. |
| files | Bind the selected device resource. Distinguish metadata, downloading, reading, creating a copy and opening a viewer. |

A localized View linked to a host Apple v1 connector may supply optional
[native panel labels](../../specifications/v1/apple-panel-labels.json).
The [build-time SDK](../../sdk/testing/apple-labels.mts) provides
`applePanelLabels(profile, caller)`. Use the exact keys for Contacts,
Notes, Photos, Music, Translation or Weather. A Weather Widget uses only
the listed Widget subset. The operation must allow that caller. Use a
required connector dependency, or an optional connector dependency when
there is no required connector. Package and connector names have no effect.

Each supplied label is an argument-free English string with optional
translations. Ordinary page references still require English. Unrecognized
keys stay in the unused report unless an explicit page reference uses them.
These labels cannot override system prompts or approval decisions. For
Weather, only the listed condition codes select labels. Unknown codes
remain literal.

A dedicated `map` View can supply argument-free labels under `ui.maps.`
for search, geocode, query, from, to, walking, driving, route, latitude,
longitude, select, center, choose and clear. Location consent, opening
Maps and approval messages use trusted host text.

On a View linked to Pages, Numbers or Keynote, use these optional native
labels without arguments. Provide one literal English key per suffix before
adding translations. The selected component language applies to display only.

- For `templates`, provide `ui.template_default`, `ui.template_clear` and
  `ui.template_next` for the default, clear selection and next offset labels.
- Pages and Keynote use `ui.status.opened` for opening, `ui.status.verified`
  for saved copies and `ui.state.{local,cloudOnly,downloading,pendingUpload,synced,conflict,error,unknown}`
  for file state. Keynote also uses `ui.status.playing` and `ui.status.stopped`
  for presentation controls.
- Numbers uses `ui.kind.{text,number,boolean,date,empty}` for cell kinds.
  Preserve the cell content, formulas, display text and names as supplied.

Unknown values remain literal. A matching word in another operation, field or
file name does not select a message. Keep all operation inputs, approvals and
receipt data unchanged when switching languages.

Both input and output use object schemas. Every object in the input,
including an array item, requires `additionalProperties: false`. Give each
array an item schema. The generic v1 schema limits apply. Each concrete
input object has at most 128 fields, each array at most 10,000 items, and
nesting ends at depth eight with the root at zero. Adapters can impose
tighter limits. Use only the typed fields supported by the target handler.
Do not pass a second operation, an arbitrary payload or executable content.

The following input keys are reserved at every level, ignoring ASCII case.
The same rules cover defaults, enum choices and runtime values.

~~~text
action operation profile capability device targetDevice deviceID targetDeviceID
path url script command payload arguments bookmark credential token endpoint
account workspace binding installation effects caller approval
~~~

Always omit `resource` for Apple Weather. For other services omit it unless needed. Its only allowed spelling, location and
value are the root string `"resource":"apple"`. The actual grant, account,
device, resource identity and revision stay under host control. Output is
a bounded data projection. It cannot authorize another read, transmission
or model use. Keep imported copies distinct from references to originals.

Confirm proposed changes against the selected service, real device, affected
items and destination. Recheck the binding, source revision and permission
at execution. Scope each outbound transfer separately, including sending
content to a cloud model. Do not interpret a shared account label, a local
sync folder or a similarly named file on another device as a substitute.
A paused account, revoked binding or changed resource blocks further use.
A fresh user selection and review are required before changing targets.

Distinguish a denied grant, an unsupported service, an offline device,
a locked or unavailable session and a conflict from an empty result.
Offer recovery on the selected device where the OS requires it. Preserve
the host's minimal receipt and report partial completion accurately.
After cancellation, timeout or disconnect, a dispatched change may have
an unknown result. Reconcile it before another attempt. Never imply that
a local save confirms cloud synchronization.

#### Apple Weather forecasts

Declare `apple.weather` with one `forecast` operation and both `read` and
`outbound` effects. The only callers are `view`, `widget` or both. Including
`agent` invalidates the entire declaration. Choose the location, time zone
and units on the authorized Mac. Use a closed empty object as input.
On each surface declare one data source and omit actions and refresh rules.

~~~json
{"id":"forecast","operation":"forecast","input":{}}
~~~

Keep layout controls independent of forecast data. Only the native panel
displays values with the official mark, legal link and unmodified warnings,
including each agency and details link. If attribution, permission, service
eligibility or freshness checks fail, hide the forecast. Keep Apple data out
of scripts, models, automation, exports and component storage. Use a separate
connector and an explicit user choice for another provider. The host selects
this contract by profile, so other providers can still name a read `forecast`.

See the [SDK example](../../docs/development.md#declare-an-apple-service)
and [positive and negative cases](../../conformance/apple/vectors.json).
