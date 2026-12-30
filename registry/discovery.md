# Discover and review a first registration

Use Node.js 24.12 or newer from the root of a reviewed checkout of
`Aides-Project/components`. Both commands read public sources. They leave the
registry, GitHub repositories, tags, Releases and public catalogs unchanged.
Neither command needs a signing key, bucket access or a write token.

## Read the candidate report

Run **Discover component candidates** on protected main or download the latest
`component-candidates-*` artifact. The workflow runs every six hours. For a
local inventory run the following commands in a fresh directory for output.

~~~sh
out=$(mktemp -d)
node registry/discover.mts > "$out/candidates.json" &&
  jq '.rows[] | select(.status != "registered" or (.issues | length) > 0)' "$out/candidates.json"
~~~

Only use a report from a successful run. A failed API request or incomplete
page stops the scan. Wait for the indicated rate limit reset and rerun from
the latest protected main. Compare the new report with the previous successful
one. A missing source or unreadable file never authorizes a withdrawal.
The workflow uses a read-only repository token for the organization listing.
Public manifest downloads receive no credentials. Treat repository text and
artifacts as data. Never evaluate their content in a shell.

| Status | Action |
| --- | --- |
| `candidate` | Review the new name, numeric identity and main manifest. Choose a category. |
| `blocked` | Correct the reported About, manifest or template issue. Scan again. |
| `pending` | Identity already recorded. Keep it pending until the first stable tag passes review. |
| `registered` | Already in entries. Check any issues separately from catalog renewal. |
| `paused`, `withdrawal-floor` | Consult the [withdrawal procedure](entries/README.md). Preserve the registration and floor. |
| `retired` | A discontinued registration retains its numeric identity. Discovery reports the archive flag and skips the manifest. |
| `excluded` | Inspect the reason, including forks, templates, archives and identity mismatches. |
| `conflict`, `missing` | Investigate the original numeric identity before taking any action. Never reassign an ID. |

The report records the development manifest's `mainVersion`. Use the
[verified signed recommendations](README.md) for installation and release
status. This workflow has no signing, publishing or About editing step.

## Review the identity and proposed category

1. Compare GitHub's public repository details with the candidate's
   `repositoryID`, organization number 368857922 and exact name
   `Aides-Project/comp-ID`. Check prior registrations and their history for
   the same name or number. Stop on transfer, replacement or withdrawal.
2. Confirm a short English GitHub About Description accurately describes the
   component. The creator can inspect a proposal with
   `node "$AIDES_COMPONENT_CLI" publication about Aides-Project/comp-ID`
   from the component checkout. Preserve human-authored text. Review the
   public value, manifest ID, real functionality, license and requested
   permissions. Replace starter content.
3. In a reviewed change add one `registry/pending/ID.json` with exactly
   `id`, `repositoryID` and `category`. Use a JSON number for the verified
   repository ID and a lowercase category matching the registry conventions.
   Run `node --test cli/test/discovery.test.mts` and rerun discovery. Expect
   one pending row with no issues. Merge this review before activation.
   Never add an existing active source to pending.

## Qualify the first release

The component maintainer should run the pinned project tests, check
`publication check --version X.Y.Z`, verify the canonical ZIP and exercise it
in a disposable host before requesting an authorized stable tag. Keep both
main and the release tags protected. A discovery report grants no permission
to create a tag or announce a release.

From a fresh checkout of central protected main, select the reviewed pending
short ID, replacing the example below. Use a new output file for each run.

~~~sh
id=example
out=$(mktemp -d)
node registry/review.mts "$id" > "$out/review.json" &&
  jq . "$out/review.json"
~~~

The command checks identity and About again, validates the development
manifest, and requires active repository rulesets with no exclusions.
Protect `refs/heads/main` against deletion and non-fast-forward updates and
`refs/tags/v*` against deletion and updates. Each reference needs one ruleset
covering both restrictions. A hidden bypass list blocks review. A maintainer
with visibility can independently confirm the lists in repository settings
or the repository ruleset API. Record the evidence and the exact rule IDs.
For example, only after confirming both lists are empty, append
`--confirmed-bypass-free 123,456` with the actual ruleset numbers. A visible
exception still blocks review. The report distinguishes API results from
maintainer attestations.

The publisher's read-only resolver checks the highest stable tag, ancestry on
protected main, successful push CI at an approved workflow revision, regular
Git blobs, package contents, matching version and the tag again. The reviewer
also checks the catalog schema, rejects an unchanged starter Skill, validates
the tagged English README and exact changelog section and reads back About.
Re-run on a changed source or stale result. No stable release means the
registration stays pending. Resolve new issues with the maintainer. Never
move an existing tag or work around an unapproved workflow revision.

Compare the returned registration with the pending file. Check the numeric
IDs, CI run, workflow revision, full commit, size and ZIP SHA-256 against the
reviewed build. Examine all grant and migration changes. Attach the results
to the activation review. Only after approval, move that same file to entries
in a separate reviewed change and validate it before submission.

~~~sh
git mv "registry/pending/$id.json" "registry/entries/$id.json"
node --test cli/test/*.test.mts
node registry/generate.mts
~~~

The review command never moves this file. Submitting or merging the activation
requires separate approval. Follow the [official preflight and rollout](README.md)
for publication. Existing registrations use their regular release and recovery
procedures. Pausing discovery does not pause signing or affect withdrawals.
