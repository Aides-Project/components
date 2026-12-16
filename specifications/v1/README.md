# Component Schema v1

An [installable Skill](../../examples/writing) includes component.json and a Markdown entry in skills/ID/SKILL.md with YAML name and description. Use UTF-8. At least one entry is required. Choose a unique ID per kind. References such as connector:docs stay within the installation. Release and minimum host versions follow SemVer. The short ID identifies a package within a source. Only the host assigns installation IDs and grants.

The manifest schema covers structure. The CLI additionally checks paths, references, payloads and archive bytes. Use one component directory. Store connector JSON under connector/, pages in views/ and widgets/, explicitly referenced JS under connector/scripts/, images under assets/ as PNG, license notices under licenses/ as .txt, and optional Skill reference Markdown files in the skill's references/ directory. Keep credentials and development files outside this directory.

Use canonical ZIP files as emitted by the CLI. Store regular files in ascending ASCII path order, mode 0100644, UTF-8 flag only, no extras, no compression, DOS date January 1, 1980 at midnight. Each path segment starts with an ASCII letter or digit, continues with letters, digits, underscores, hyphens or periods, and cannot end with a period. No case collisions or links. Maximum 240 bytes and seven segments per path, 128 files, 512 KiB per file, 4 MiB total payload and 5 MiB per archive.

Publishing requires a tag matching the manifest version with a leading v. Review permissions and data migrations, test the final package in an isolated Aides workspace, then approve publication. A SHA-256 digest verifies byte identity. The host checks permissions again at every operation.
