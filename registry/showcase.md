# Component release showcase

A GitHub Release on an official component is a public change record for
subscribers. Aides still installs the canonical package selected by its
verified registry. Keep all three boundaries in place.

- Protect `main` and the `v*` tag rules against unauthorized changes and
  deletion. Do not give the showcase App a bypass. Keep official component
  tag checks read-only.
- Only the [official publisher](README.md) can advance a registry pointer.
  A new tag, successful build, snapshot or notification alone cannot start
  public distribution.
- [Showcase](../.github/workflows/showcase.yml) runs the reviewed tools on
  protected `Aides-Project/components` main. It never checks out component
  code, runs package scripts, writes tags or uploads assets. A release can
  have GitHub's built-in source links. They are unsuitable for installation.

## Public evidence and notifications

After public confirmation, the publisher reports each channel's revision,
digest and change flag. The website step only sends a `registry-published`
wake-up using the optional existing `WEBSITE_DISPATCH_TOKEN` in
`registry-production`. Restrict this separate credential to the website
dispatch destination. When both channels change, the payload identifies v2.
A legacy-only change uses the original v1 payload. The website verifies
public inputs independently and reconciles twice an hour on missed events.

For changed channels a separate read-only job downloads the public pointer
and signed snapshot again and compares them with the confirmed event.
Inspect the `publication-receipts-RUN-ATTEMPT` artifact within 90 days.
A matching successful `Public registry vN/rREVISION/DIGEST/TIMESTAMP` job
records the activation in Actions history. The history reader also checks
the publisher identity, publication step, time interval and signed archive.
The artifact itself grants no authority. To preserve checkpoints before
retention expires, review and append verified records to
[publications.json](publications.json). If evidence was lost, investigate
against the live pointers and trusted records. Never infer activation from
an orphaned snapshot or invent the original release date.

The independent showcase workflow wakes on a completed successful
**Official registry** run, including a successful unchanged reconciliation.
It ignores preflight, skipped publishing and unrelated workflows. It also
runs at minute 49 every six hours UTC and accepts manual runs. No upstream
artifact is executed or used to select a target. A failed notification,
receipt collection or showcase operation does not undo a signed publication.

## Reconcile with a component repository token

The [single-component reusable workflow](../.github/workflows/showcase-component.yml)
works without a cross-repository App installation. Choose one automatic
writer per repository. Keep central automatic writes disabled during a
per-repository rollout. A fresh preview and read-back are safe on either
path.

1. In each official component repository, restrict the
   `component-showcase` environment to protected main. Configure no secrets.
   Keep `main` and stable tags protected without a bypass for Actions.
2. Use the template's `.github/workflows/showcase.yml` caller on protected
   main. Pin `Aides-Project/components/.github/workflows/showcase-component.yml`
   to a reviewed, published 40-character tools commit. Grant only
   `contents: write` and pass no secrets. The reusable workflow checks its
   [own resolved workflow identity](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#job-context)
   before checking out that exact central commit. The caller repository
   never supplies executable files. Run on GitHub.com with support for
   `job.workflow_repository`, `job.workflow_ref` and `job.workflow_sha`.
3. Select manual preview on main, then `apply: true` for one verified
   `version` and `limit: '1'`. Use the same read-back checks as for the
   central workflow below. Omit the version for automatic batches. Run
   on a staggered schedule or a `registry-published` dispatch. A dispatch
   payload cannot select the repository, release, commit or token.
4. The caller's short-lived Actions token is limited to its own repository
   for writes. The job checks the current component branch and reads
   registration data at current protected tools main. An unregistered
   component produces a skip report. Subsequent approval and signed
   publication need no new pin solely for registration. Pause and
   withdrawal changes are checked before processing, even on an old pin.
   A pin that predates the `retired` registration field rejects that field.
   Before marking a component retired, complete any desired withdrawal
   notices and update its caller to a reviewed compatible pin or disable
   its release reconciliation. An updated caller skips retired sources
   both during selection and when rechecking before release work.
5. To pause this path, disable the component's showcase caller and cancel
   in-flight runs in that repository. Central App flags control the central
   workflow only. Keep the independent registry tag checks enabled.

## Preview and enable the central App workflow

See the [CLI reference](showcase-cli.md) for report fields and selection options.

1. Start on current protected main. Check public data with
   `node registry/showcase.mts` using Node 24.12+ or request **Component
   release showcase** on main in `preview` mode. An optional read-only
   `GH_TOKEN` increases the public API quota for local checks. The Actions
   preview uses the central read-only job token. It cannot see private
   drafts on component repositories. Review the `showcase-RUN-ATTEMPT`
   artifact within 30 days. Inspect each repository ID, stable tag, commit,
   digest, planned body, Latest choice, changes and problems. The report
   contains untrusted text. Open it as data.
2. Protect a distinct `component-showcase` environment for main only. Use
   approval rules suited to the rollout. Require reviewed main changes to
   the workflow and central tools. Keep the App private key out of
   repository-wide secrets, PRs, component repositories, registry signing,
   storage, About management and website deployment.
3. With separate operator authorization, use a dedicated GitHub App
   installation on selected Aides-Project component repositories. Grant
   **Contents read and write** and the mandatory metadata read access only.
   The normal full scan includes reviewed [registrations](entries/) other
   than retired sources. It includes paused repositories so existing
   records can reflect withdrawal. Retirement freezes Release maintenance.
   The central run excludes retired repositories from its selected targets
   and keeps their signed history without reading their GitHub tags or ZIPs.
   Selecting only a retired project fails without widening the request.
   Include new approved repositories in the installation before enabling
   them. Never install on all organization repositories for this task.
4. In that environment set numeric `SHOWCASE_APP_ID` and
   `SHOWCASE_INSTALLATION_ID` variables and the PEM
   `SHOWCASE_APP_PRIVATE_KEY` secret. Set `SHOWCASE_ENABLED=true` for manual
   writes. Leave `SHOWCASE_AUTOMATIC` unset until rollout succeeds.
   The wrapper requests a [short-lived installation token](https://docs.github.com/en/rest/apps/apps#create-an-installation-access-token-for-an-app)
   for only the selected registered IDs, verifies its scope and expiry,
   and [revokes it](https://docs.github.com/en/rest/apps/installations#revoke-an-installation-access-token)
   after the CLI returns. A forcibly interrupted runner may leave that
   token valid until its one-hour expiry.
5. Choose one verified version and run `apply` with `component` set to
   the short ID, `version` to the stable version without `v`, and `limit`
   to `1`. Verify the tag and commit again, release URL, body, public
   non-prerelease status, empty assets list, expected Latest pointer and
   Marketplace anchor. Confirm that only the signed package is installable.
   Repeating the same selection should show no change.
6. Clear the filters and apply small batches in reviewed order. The limit
   counts mutations, defaults to 10 and accepts 1 through 100. Review
   deferred entries and errors before continuing. Set
   `SHOWCASE_AUTOMATIC=true` alongside `SHOWCASE_ENABLED=true` for automatic
   reconciliation after publication and on schedule. Missing flags keep
   automatic runs read-only. Missing App configuration during an enabled
   apply produces a preview and a failed run.

## Retry or pause

Use a fresh manual run on current main after fixing the cause. On timeout,
read the remote release before retrying. Check for drafts, human edits,
missing or moved tags, identity conflicts, scope mismatches, API limits and
publication evidence gaps. Avoid modifying human records to force a match.
Never re-tag, re-sign, change a package, delete history or lower a revision
to repair display. Follow the registry withdrawal procedure separately.
The next reconciliation can mark a matching generated record withdrawn.

Unset `SHOWCASE_AUTOMATIC` to allow manual repair only, or unset
`SHOWCASE_ENABLED` to disable all writes. Disable the independent workflow
and cancel any in-flight showcase run for emergency suspension. Revoke the
App installation or rotate credentials if exposure is suspected. Website
reconciliation and the registry continue independently.

Run the offline workflow checks with
`node --test cli/test/showcase-workflow.test.mts cli/test/website-notification.test.mts`.
