# Repository registrations

Keep one ID.json per reviewed official package. Register only the component ID, category and verified numeric GitHub repositoryID. The publisher also enforces the path Aides-Project/comp-ID and organization number 368857922. Unlisted projects, including forks with the same ID, remain independent. Registration alone does not deliver a version.

Follow [candidate discovery and first registration](../discovery.md) before
adding a repository. Check its public About description, README and exact
version notes during review. Discovery reports and documentation issues
are independent of existing catalog renewal and withdrawal. The publisher
continues to enforce its source, tag, package and identity checks.

Keep reviewed candidates without a stable release in `registry/pending/`.
The publisher only reads JSON files directly under `registry/entries/`.
Verify the stable tag, package, protected main commit and successful push
checks at an approved workflow revision before activating a candidate.
Move its JSON file here in a reviewed commit after those checks pass.
Never stage a previously active source by moving it out of this directory.
For a new source, a missing tag or a prerelease alone blocks renewal of both catalogs, even
when only v1 writes are enabled. Never use a withdrawal record as a
placeholder for a first release.

## Stop recommendations

Keep the registration and numeric identity. Check both signed channels
and their [activation records](../showcase.md#public-evidence-and-notifications).
Set `withdrawnThrough` to the exact highest version that must stay unavailable.
This covers older tags too. Never lower the floor or reassign an ID.

| Registration | Effect |
| --- | --- |
| `withdrawnThrough` alone | The publisher still checks the source. A higher stable tag may qualify. |
| Floor and `paused: true` | Suspend an untrusted source. To resume, verify its identity and a higher release, then clear only the pause. |
| Floor and `retired: true` | Retire a discontinued component. Both catalog scans skip the repository and its tags, even if the repository is archived or a newer tag appears. |

Use only the literal `true` for `retired` and omit `paused` when retiring.
The publisher checks the registered ID and floor against any recommendation
in the current signed v1 and v2 pointers. It does not scan older revisions
for this check. Review earlier activations and their signed snapshots
separately. Resolve gaps in the records or a higher published version before
approving the floor. Preserve all snapshots and ZIPs.
Returning a retired project to distribution requires a separate review of
the same repository and a higher release before removing `retired`.

Follow the [operating procedure](../README.md#retiring-a-component) before
changing the registration or archiving a repository.
