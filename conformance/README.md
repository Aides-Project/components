# Offline conformance

Use the examples/ directories as the two valid inputs. Rebuild with node cli/index.mts package examples/writing or examples/observations and compare the final archive against valid/hashes.json. Run node --test cli/test/*.test.mts from the repository root to replay the same cases used in CI.

Apply each invalid/manifest.json set object as a shallow overlay on the Writing manifest. Compare the machine-readable code and field, including the JSON Pointer fragment. Apply security/archive.json additions before encoding a package, one per case, using a byte of value 0 unless size is specified. The CLI rejects unsafe paths before insertion. The compatibility sample is an unpublished prototype with no minimum host version. Reject its installation even though it uses schemaVersion 1. Existing workspace migrations are independent.
