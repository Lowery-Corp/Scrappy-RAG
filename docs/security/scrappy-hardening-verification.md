# Scrappy Hardening Verification

This document records verification for the hardening work on the `dev` branch.

## Focused security verification

Executed in a freshly built backend image with non-production dummy environment values:

- `tests.test_security_contracts`: 5 passed
- `tests.test_storage_security`: 4 passed
- `tests.test_ownership`: 2 passed
- `tests.test_ingestion_states`: 3 passed
- `tests.test_contracts`: 4 passed
- `tests.test_auth_contract`: 2 passed after strict auth-response validation
- Full pytest suite: **39 passed** in a disposable backend container after installing the test-only `pytest-asyncio` plugin.
- `python3 -m compileall -q backend`: passed.
- Interpolated request-path SQL scan: 0 matches.

## Implemented controls

- Client update schemas reject ownership and relationship changes.
- Job counters and pagination values are bounded.
- File-job lifecycle transitions are validated.
- Embeddings must contain exactly 1536 dimensions.
- Storage paths are restricted to the `home/` namespace and reject traversal, absolute Windows paths, and empty paths.
- Ownership helper queries scope files by user ID and exclude deleted files.
- Missing parent files are rejected before file-chunk creation.
- Auth-service user responses are strictly validated; malformed IDs, usernames, admin flags, or extra fields are rejected.

## Remaining verification limitation

The repository does not contain the environment files required by the normal Compose stack, and the development Compose project was not running during inspection. The full pytest suite requires `pytest`, which is not included in the backend runtime requirements. Live database, Redis, MinIO, worker, and cross-account HTTP tests remain to be run in a disposable or fully configured Compose environment.

No live database migration, deployment, or push was performed.
