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
A missing tag or a prerelease alone blocks renewal of both catalogs, even
when only v1 writes are enabled. Never use a withdrawal record as a
placeholder for a first release.

Set withdrawnThrough to the exact highest version that must stay unavailable. This also blocks older tags. To suspend an untrusted repository completely, set paused to true as well. Keep both the registration and the withdrawal record. Resume by verifying the same numeric source, shipping a higher version, then clearing only paused. Never lower withdrawnThrough or reassign an existing package to a replacement repository. Review the [operating procedure](../README.md).
