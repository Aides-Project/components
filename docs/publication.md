# Prepare a component repository

The GitHub **About** description is a short introduction that can change
between releases. Marketplace takes the user guide and version notes from
the exact source commit in the verified catalog. The signed entry and
package determine compatibility, permissions requested and installation
eligibility. Editing a document never changes a grant or an installed package.

## Create a project

Use Node.js 24.12 or later. Start from reviewed local checkouts of these
tools and the [project template](https://github.com/Aides-Project/template-comp-repo).
Run the following from the tools root with the template in a sibling
directory. Choose an unused destination. This example creates local files
only.

~~~sh
export AIDES_COMPONENT_CLI="$PWD/cli/index.mts"
node "$AIDES_COMPONENT_CLI" create ../comp-practice practice \
  --template ../template-comp-repo \
  --description "Review words in a practice deck."
cd ../comp-practice
node "$AIDES_COMPONENT_CLI" publication check
~~~

The generated repository starts with a sample Skill, a test, a README and
an empty Unreleased section. Replace the starter with your implementation,
examples and tests. Set the display name and review the English description
in `component/component.json`. Check the license and notices. Only files in
`component/` enter the ZIP. Keep documents and project tests in the
repository outside that directory.

The starter has no Widget. Keep the generated `test/widgets.test.mjs`
when replacing the Skill test. It uses `AIDES_COMPONENT_CLI` to compare each
declared Widget with the inspected presentation list. Follow
[the Widget guide](development.md#add-or-migrate-widgets) before adding a
Widget. Use the matching CLI, SDK and schemas together.

When the reviewed template includes `artwork/README.md`, `create` copies
only that checklist from `artwork/`. Keep it as a regular UTF-8 file of
at most 256 KiB and avoid links in its path. Older templates can omit the
checklist. If `AGENTS.md` links to the missing checklist, restore it in
the template before creating a project. For each official component,
prepare original color and monochrome icons, an illustration and a banner
beside the checklist. These files stay outside the runtime ZIP.

Alternatively, use **Use this template** on GitHub and follow the template's
[creator checklist](https://github.com/Aides-Project/template-comp-repo/blob/HEAD/CONTRIBUTING.md#creator-checklist).
Remove the sample history, tests and unused examples from a new copy. Keep
all actual history in an existing project. The [init command](development.md)
is sufficient for a local package without repository files.

### Verify the workflow callers

Use an unmodified, reviewed template. The CLI checks the complete caller
files against the shared workflow shapes before writing a project. Check
the references from the generated repository root.

~~~sh
grep -E 'uses:|cron:' .github/workflows/*.yml
~~~

The current template has four references across `check.yml`, `release.yml`
and `showcase.yml`. They must use the same reviewed full commit. Check that
the public tools repository at that commit contains `check.yml`,
`release.yml` and `showcase-component.yml` under `.github/workflows/`.
Run its CLI for package checks. The offline creation command cannot establish
that a commit is public or approved. Update all references together.

For a [connector migration](development.md#add-or-migrate-connectors),
verify that this exact tools revision can package and verify the new
`connectors/` layout. If the pinned CLI predates the change, run the
matching tools locally and wait for a reviewed public revision before
updating the callers or requesting a tag. Keep historical tags intact.

For Widgets, verify that the selected revision offers `preview --size`,
`cli/check-widgets.mts` and the reusable check's Widget tests. A caller
pinned to older tools cannot certify this format. While waiting for a
reviewed public commit, run [the offline preflight](development.md#check-the-final-widget-package)
with a local checkout and keep the existing callers intact.

After approval, follow [workflow rotation](../registry/README.md#reusable-workflow-rotation).
Add the public immutable revision to `reviewedChecks` before rotating
the template and component callers. Preserve every pin still needed by
an eligible tag. Update the four references together in each repository,
preserving its schedule and guards. Generate a fresh project, add a Widget
and repeat project tests and ZIP checks against that exact revision. Check
each protected push run and its resolved workflow before requesting a tag.

The CLI also accepts older templates without `showcase.yml`. It leaves the
file absent in that case. For an official project, adopt the current
template callers together before requesting registration. If the old tools
predate `publication`, run documentation checks separately with a reviewed
revision that lists this command in `--help`.

### Verify official release records

For a public, non-fork `Aides-Project/comp-ID` repository, protect `main`
and limit the `component-showcase` environment to that branch. The generated
caller checks every twelve hours at a minute derived from the component ID.
For example, `practice` runs at minute 27 UTC. When copying the template on
GitHub, follow the [manual scheduling instructions](https://github.com/Aides-Project/template-comp-repo/blob/HEAD/CONTRIBUTING.md#verify-official-release-records).
Independent repositories and forks skip this job. The tag workflow keeps its
separate independent release path.

After approval and signed publication, an authorized maintainer can preview
a reconciliation. Replace the example repository and version with an actual
registered component and its published version. Omit the version argument
to preview all verified releases.

~~~sh
gh workflow run showcase.yml --repo Aides-Project/comp-practice --ref main \
  -f version=1.0.0 -F apply=false
~~~

Review the run's `showcase-report.json` artifact. Resolve conflicts and check
the existing tag before an authorized retry with **apply** enabled. Scheduled
runs automatically apply verified changes. Only the central workflow checks
publication evidence and writes the display record using the repository's
short-lived token. Keep signing credentials and component scripts out of
this job. Check the tag commit, Latest and empty asset list. Installation
continues through the signed catalog.

## Verify About

Choose a public, active, original repository named `Aides-Project/comp-ID`
for an official component. Match ID to the manifest's short ID. In
**About → Description**, write one English sentence about what someone can
do and with what. State when availability is pending. Check against current
capabilities and service limits. Omit versions, badges, keyword lists and
promises about unavailable services.

From the component repository root, use the GitHub CLI with read access.
Replace OWNER and the example name with the real repository.

~~~sh
node "$AIDES_COMPONENT_CLI" publication about OWNER/comp-practice --json
~~~

Compare the owner ID and repository ID with trusted registration records.
Review the current description and the proposal from your local manifest.
Preserve existing wording and flag differences for its author. For a
`missing` result, fill the blank field on GitHub and run the command again.
An authorized creator can instead append `--apply` after reviewing the
proposal. The command checks again for a blank field, updates only the
description and reads it back. Record the old value, proposal, numeric
IDs and final value. After a timeout read the current state before retrying.
If a correction is needed, check for intervening edits first. Keep this
permission out of project checks and website jobs.

## Write the README

Use the English [README example](../conformance/publication/README.md).
Give each section a single level-two heading and substantive text. The
first six sections appear on Marketplace. Keep contributor instructions
and license information in the final three sections on GitHub.

| Heading in README.md | Translation ID | What to explain |
| --- | --- | --- |
| Overview | `overview` | Who benefits and which tasks are in scope |
| Features | `features` | Actions, results and known limitations |
| Getting started | `getting-started` | Shortest path to the first result in Aides |
| Examples | `examples` | Concrete input, expected result and what to check |
| Requirements | `requirements` | Devices, accounts, service availability or no extra requirements |
| Permissions | `permissions` | Why each grant is needed, where data goes or why no grants are needed |
| Development | `development` | Build, test and verify the package from source |
| Contributing | `contributing` | How to propose and test a change |
| License | `license` | Applicable terms and notices |

For an optional [translated README](../conformance/publication/README.zh-Hans.md),
append each stable ID to its translated heading, as in
`## 使用入门 {#getting-started}`. Use a canonical BCP 47 suffix for each
language, for example `README.zh-Hans.md`. English lives in `README.md`. Keep component UI messages in
[their own locale files](development.md#add-a-language-offline).

## Write release notes

Maintain one English [CHANGELOG.md](../conformance/publication/CHANGELOG.md)
at the repository root. During development collect changes under the
optional `## Unreleased`. Before requesting a tag, move the relevant
changes under the manifest version. This example illustrates the format.

~~~markdown
# Changelog

## Unreleased

## 1.2.0

### Added

- Reveal a hint before checking your answer.

### Upgrade

- Select your practice deck again to enable hints.
~~~

Use one `## X.Y.Z` per version, newest first. Choose only the categories
that apply from Added, Improved, Fixed, Changed, Removed, Security and
Upgrade. Use each once as a level-three heading. Explain changes people
will notice, migrations, permission changes and required steps. Leave
dates, download links, installation buttons and the minimum Aides version
out of the notes. The catalog supplies the minimum version for each release.

A [translated changelog](../conformance/publication/CHANGELOG.zh-Hans.md)
such as `CHANGELOG.zh-Hans.md` can cover a subset of English versions. Keep the same version headings and
translate the categories and text. Missing translations fall back to
English for the corresponding version. Keep unreleased changes out of
each published section in every language.

### Markdown limits

Use ordinary UTF-8 Markdown files up to 256 KiB each. Prefer short paragraphs,
lists, inline code and fenced examples. Use hash marks for headings. Use
single-line inline HTTPS or repository-relative links with descriptive
labels. Give images alt text. Relative links and images resolve against the
same repository and commit. Avoid parent paths, raw HTML, scripts, MDX,
reference definitions and credentials. Repository content cannot supply
an official install action.

## Check a version

From the project root, run the first command during development. Run the
version check when the release notes are ready.

~~~sh
node "$AIDES_COMPONENT_CLI" publication check
version=$(node -p "require('./component/component.json').version")
node "$AIDES_COMPONENT_CLI" publication check --version "$version" --json
~~~

Both commands accept a repository directory immediately after `check`.
The version check expects a stable version without the leading `v`, a
matching manifest and a unique, populated first numbered section. Review
any translation fallbacks. The reported tag is the expected spelling.
This offline check neither creates a tag nor proves publication.

Run the [project tests and release checklist](development.md#release-checklist)
on the same source. Confirm the verified final ZIP works in a disposable
workspace. Keep the manifest version, tag and notes aligned. Never retag
a published commit to refresh its documentation.

## Request the first official listing

1. Confirm the short ID, numeric owner and repository IDs, actual About
   description and category. Check the [discovery report](../registry/discovery.md).
   Investigate missing or conflicting identities. A candidate can be
   reviewed for [pending registration](../registry/entries/README.md).
   Empty projects, template copies with sample code, forks and archived
   repositories are ineligible.
2. Protect `main` against force pushes and deletion and `v*` tags against
   updates and deletion. Inspect bypass rights on this repository. Require
   a successful push check with an approved workflow pin on the intended
   protected commit. A manual test run alone is insufficient. Resolve
   documentation warnings before tagging. The shared check reports issues
   during development and requires valid release notes on a stable tag. With approval, create the
   matching stable `vX.Y.Z` tag. The official tag check is read-only.
3. Ask the reviewer to verify the pending registration with
   `node registry/review.mts ID` in the tools checkout. Check the tag,
   full commit, actual CI run and workflow revision, documentation, ZIP
   digest, size and minimum host version. Review the final package in an
   isolated host. Only after review move the registration into
   `registry/entries/` in an approved change. Registration alone cannot
   make the package available.
4. Follow [official catalog operations](../registry/README.md) to publish.
   Confirm the public signed pointer, matching snapshot, package digest
   and source. A tag, a preflight, an isolated snapshot or a GitHub Release
   cannot authorize an installation. For an independent project, follow
   the [separate release checklist](development.md#release-checklist).

## Verify public history

After public catalog verification, the [central Release job](../registry/showcase.md)
can create a public GitHub Release for subscribers on the **existing tag**.
The job and Marketplace read the same version section at the verified
commit. Check the component name, tag, minimum Aides version, upgrade steps
and Marketplace link. Official releases have no uploaded package or
checksum. GitHub's automatic source archives cannot be installed in
production. Do not enable the independent repository upload job for
official components.

Check the English and Chinese pages at `/marketplace/ID` and
`/zh/marketplace/ID`, including `#changelog` and `#vX.Y.Z`. Verify the
original README link, language fallback and any GitHub Release link.
Marketplace can show verified changes before the Release link exists.
Check the current installation source separately against the signed
catalog. Historical entries must never offer old package downloads.

### Recover a missed Release

- Preview the [reconciliation](../registry/showcase.md) first. Compare
  numeric repository ID, tag, full commit and package digest with verified
  publication records. Combine matching v1 and v2 evidence once per
  repository ID and tag. Preserve legacy recommendations. Stop and
  investigate any disagreement or ambiguous publication history.
- Review older Markdown at that commit. Only use the exact version, even
  if an old heading carried an Unreleased suffix. Never guess a version
  from draft text. Record missing details. For incomplete old guides,
  show the verified summary and source link. Correct future documentation
  on the development branch for the next normal release.
- Use the first proven publication time when available. Otherwise omit
  the date. Neither a commit time, catalog renewal nor a later GitHub
  backfill establishes that date.
- After approval, check one verified release, then work in small batches
  from oldest to newest. Keep old versions out of Latest. Verify the
  resulting tag, Latest and empty uploaded asset list. Preserve human
  text and drafts. Read back after a timeout before retrying. Retry the
  display job separately from signing, package publication and website sync.
- Respect `paused` and `withdrawnThrough`. Never backfill an unavailable
  version under those restrictions. Mark withdrawn records and remove
  installation guidance while preserving history. A missing recommendation
  or temporary network error cannot establish withdrawal. A fix requires a
  higher version. Never repoint a tag, overwrite a package or roll back
  a signed revision.

Release writes require a separately protected, narrowly scoped identity.
Keep it away from component scripts, pull requests, signing credentials,
About edits and the website. Read repository documents as untrusted data.
