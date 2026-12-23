# Repository registrations

Keep one ID.json per reviewed official package. Register only the component ID, category and verified numeric GitHub repositoryID. The publisher also enforces the path Aides-Project/comp-ID and organization number 368857922. Unlisted projects, including forks with the same ID, remain independent. Registration alone does not deliver a version.

Keep new registrations on a development branch until each repository has
a reviewed stable tag on protected main with successful push checks at an
approved workflow revision. Verify the tag and package before merging the
registration. A missing tag or a prerelease alone blocks renewal of both
catalogs, even when only v1 writes are enabled. Never use a withdrawal
record as a placeholder for a first release.

Set withdrawnThrough to the exact highest version that must stay unavailable. This also blocks older tags. To suspend an untrusted repository completely, set paused to true as well. Keep both the registration and the withdrawal record. Resume by verifying the same numeric source, shipping a higher version, then clearing only paused. Never lower withdrawnThrough or reassign an existing package to a replacement repository. Review the [operating procedure](../README.md).
