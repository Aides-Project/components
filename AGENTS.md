# Maintaining the public tools

Read README.md, docs/development.md and specifications/v1 before changing the contract. Keep schema versions, CLI checks, offline fixtures, SDK types and documentation consistent. Use synthetic data. Do not fetch dynamic schemas or execute scripts from input packages. Preserve the read-only testing boundary and pin action revisions.

Run node --test cli/test/*.test.mts and node registry/generate.mts. Review the index diff. Build, verify and compare both examples with conformance/valid/hashes.json. For a UI change, preview all states and record which checks ran. Treat public pushes, tags and release publication as separate permissions.
