# Recommended releases

Add one ID.json file per verified official component. Use the keys id, repositoryID, category, version and digest. Set repositoryID to the numeric GitHub repository ID and digest to the lower-case SHA-256 of the released ZIP. Only stable, immutable releases from Aides-Project/comp-ID are eligible. Run node registry/generate.mts, review the diff and commit the updated index with the entry. Keep this directory empty of entries until an actual release exists. Removing an entry leaves installations and local data untouched.
