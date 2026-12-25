# Maintaining the public tools

Read README.md, docs/development.md and specifications/v1 before changing the contract. Keep schema versions, CLI checks, offline fixtures, SDK types and documentation consistent. Use synthetic data. Do not fetch dynamic schemas or execute scripts from input packages. Preserve the read-only testing boundary and pin action revisions.

Run node --test cli/test/*.test.mts and node registry/generate.mts. Keep registry/index-v1.json frozen. Review numeric registrations, withdrawal floors and pinned checks. Read registry/README.md before changing delivery, and keep conformance/registry/vectors.json aligned with client and website tests. Signing keys and bucket access belong only in the protected registry-production environment. Build, verify and compare both examples with conformance/valid/hashes.json. For a UI change, preview all states and record which checks ran. Treat public pushes, tags and release publication as separate permissions.

For every extension verify the following seven properties.

1. A workspace with no components still supports ordinary chat.
2. Official packages use the same public contracts as independent developers.
3. Users own their data and retain it after removal.
4. One operation definition can have multiple callers. Authorize each caller separately.
5. Removing a package affects only its actual dependents.
6. The host owns permissions, credentials, persistence and native rendering. Share repeated pure calculations through the build-time SDK.
7. Unrelated chat and hidden pages do no speculative package work.

Review deferred capabilities when a concrete workflow reaches their limits. Keep the caller matrix and shared examples current. Run the isolated debug host flow against a verified final archive. Production installs require the signed official catalog.

Before creating a component or changing publication checks, read
[the authoring guide](docs/publication.md). Start from the reviewed template,
replace its sample implementation and clear sample history in new projects.
Verify GitHub About against the intended numeric identity. Preserve existing
descriptions. Editing a blank description requires separate authorization.

Check all nine README headings, translated IDs and per-version notes with
`publication check` at the project root. Run it again with `--version X.Y.Z`
before requesting a tag. Keep root documents out of component archives.
Update [format cases](conformance/publication) and all parser consumers
together. Test malformed links, older headings and translation fallback.

Follow [first registration review](registry/discovery.md) and
[protected Release reconciliation](registry/showcase.md). Discovery can
propose a candidate only. Verify public catalog evidence and the original
tag before creating any display record. Keep official tag checks read-only,
preserve human releases and never upload official ZIPs to GitHub.
