# Component release showcase

A GitHub Release is a public changelog and subscription event. Aides still
installs from the signed registry. GitHub's automatic source archives cannot
be used as component packages. Neither a Release nor a version heading can
add a recommendation to either channel.

## Review a batch

Run from a trusted checkout of the tools repository with Node 24.12 or
newer. Use a read-only GitHub token in GH_TOKEN for API rate limits. Public
proof, tags and installation data are fetched again on every invocation.

~~~sh
node registry/showcase.mts --limit 100 > preview.json
node registry/showcase.mts --component calendar --version 1.3.0 --limit 1 > pilot.json
node --test cli/test/showcase*.test.mts
~~~

The first two commands only read public data. Use the exact version and
component from a verified row for a pilot. Public previews may not see
drafts. In the protected workflow, the scoped writer repeats the checks
including draft visibility before changing anything. Treat all Markdown,
titles and diagnostics in the JSON report as untrusted data.

Review repository ID, tag, commit, digest, minimum version in the generated
text, changelog excerpt, marketplace link and latest selection. A known
activation date can appear in publishedAt. Missing dates are left out.
Older headings may be reported in issues even when the target excerpt was
recognized. Missing text yields only signed facts and a report for review.
A duplicate target section or unsafe content requires investigation.

## Apply and verify

1. Run **Component release showcase** on protected main in preview mode.
   The [workflow operator](showcase.md) must configure the separate component-showcase environment
   and a GitHub App scoped to the selected official repositories. Keep
   automatic writes off during the initial audit.
2. Once authorized, run apply for one verified component and version with
   limit 1. Check the existing tag commit before and after, published text,
   empty assets list, Latest and the website version link. Confirm installation
   still uses the signed catalog. A failed pilot needs investigation before
   proceeding.
3. Apply reviewed batches in the same workflow. With an empty version
   selector, records for each repository are processed oldest first. Limit
   counts planned write attempts, defaults to 10 and accepts 1 through 100.
   Deferred rows remain for the next run. Verify the report and repeat until
   all desired records are unchanged or explicitly skipped. Enable automatic
   reconciliation only after reviewing the initial rollout.
4. Check the report artifact even on a failed run. Each error identifies a
   repository and version when possible. Resolve identity conflicts, manual
   edits, unprotected tags, drafts, extra assets or access failures separately.
   Respect GitHub rate limits before retrying. After a timeout the job queries
   the tag and releases again. Rerun the same selection to reconcile missing
   work. Do not create a replacement tag or manually replay an HTTP write.

The same CLI can run in the [pinned reusable workflow](showcase.md) with
a component repository's own Actions token. It requires protected main, an
explicit component selection, the registered repository name and numeric
IDs, and the matching signed entry. Registration data comes from current
protected tools main. A caller pinned before its registration can start
once reviewed and publicly signed. A pending registration skips the write.
The same lookup respects subsequent pauses and withdrawals.
Start with a single verified version
and limit 1. The component workflow cannot write another repository. The
central App workflow remains available for separate reconciliation.

The automated marker binds a generated block to the repository ID, tag,
commit and package digest. Text outside the block survives withdrawal.
Edited generated content and manually authored records require review.
Paused sources cannot receive new records. After a verified withdrawal,
an existing automatic record retains its history with a withdrawal notice
and without the marketplace link. A missing record stays absent. The job
never deletes releases, tags or assets.

Pause the showcase independently if necessary. Signature renewal,
withdrawal, website data and application updates do not wait for its
success. For GitHub behavior see [verification of existing tags](https://cli.github.com/manual/gh_release_create)
and [release and Latest settings](https://docs.github.com/en/rest/releases/releases).
