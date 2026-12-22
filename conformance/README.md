# Offline conformance

Use the examples/ directories as the two valid inputs. Rebuild with node cli/index.mts package examples/writing or examples/observations and compare the final archive against valid/hashes.json. Run node --test cli/test/*.test.mts from the repository root to replay the same cases used in CI.

Apply each invalid/manifest.json set object as a shallow overlay on the Writing manifest. Compare the machine-readable code and field, including the JSON Pointer fragment. Apply security/archive.json additions before encoding a package, one per case, using a byte of value 0 unless size is specified. The CLI rejects unsafe paths before insertion. The compatibility sample is an unpublished prototype with no minimum host version. Reject its installation even though it uses schemaVersion 1. Existing workspace migrations are independent.

Run node conformance/export.mts [output-directory] to materialize two valid archives, seven manifest mutations, a prototype and vectors.json with expected results and digests. The default output is dist/conformance. Pass the same bytes to each implementation and compare status, error code and field. The export command does not use the validation routine to choose its expectations.

[Host operations](host.json) contains independent cases with name, minimum,
connector and valid. Place connector at connector/demo.json in a v1 manifest
with minAidesVersion set to minimum and a single connector entry named demo.
Check both directory and verified ZIP paths. The connector schema checks
structure, effects and callers. The package validator additionally checks
minimum version and resolves resource and connection references. Each
positive case is an authoring contract, independent of live grants, device
support or protocol handler availability.
