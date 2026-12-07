# Scrappy Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden the Scrappy backend against cross-account object access, unsafe client-controlled state, storage path abuse, and partial file-ingestion failures while preserving existing API contracts where safe.

**Architecture:** Keep authentication ownership rooted in `AuthorizedUser.id`. Add reusable ownership and validation helpers at the repository/service boundary, separate client-writable schemas from server-owned fields, and make storage/ingestion operations idempotent and concurrency-safe. User-facing routes remain user-scoped; data routes remain admin-only with explicit parent/child validation.

**Tech Stack:** FastAPI, Pydantic v2, SQLAlchemy async, PostgreSQL, Redis, MinIO, pytest/unittest, Docker Compose.

**Spec:** The preceding Scrappy hardening inspection report in this conversation; no standalone spec file existed at plan creation.

## Global Constraints

- Work only in `/srv/projects/personal/Scrappy-RAG-dev` on branch `dev`.
- Do not push to any remote branch.
- Do not run migrations against the live database.
- Do not expose or print credentials, tokens, `.env` contents, or private application data.
- Preserve existing behavior unless a change is required for ownership, validation, consistency, or security.
- Every production change must have a failing regression test observed before implementation.
- Use SQLAlchemy expressions for request-path database access; no interpolated SQL.

## Review Focus

- A valid foreign user/file/conversation UUID must never return or mutate another user’s data.
- Client payloads must not be able to transfer ownership or forge worker/lifecycle state.
- Storage paths using `..`, absolute paths, separators, or root deletion must be rejected consistently.
- Concurrent first-use provisioning must produce one durable filestore and one bucket reference.
- Retried uploads and worker dispatches must not create duplicate jobs or orphaned metadata.

---

### Task 1: Ownership boundaries and server-owned schemas

**Files:**
- Modify: `backend/schemas/user_file.py`
- Modify: `backend/schemas/file_job.py`
- Modify: `backend/schemas/file_chunk.py`
- Modify: `backend/schemas/conversation_message.py`
- Create: `backend/core/validation.py`
- Create or modify: `backend/tests/test_security_contracts.py`
- Modify: `backend/repositories/user_file.py`
- Modify: `backend/repositories/file_chunk.py`

**Interfaces:**
- Produces `validate_nonnegative_integer(value: int, field_name: str) -> int` and `validate_vector_dimensions(value: list[float], dimensions: int = 1536) -> list[float]`.
- Public update schemas no longer accept immutable ownership or relationship fields (`user_id`, `file_id` where applicable).
- Lifecycle fields use explicit allowed values and reject unknown states.

- [ ] Write failing tests proving `UserFileUpdate` rejects `user_id`, `FileChunkUpdate` rejects `file_id`, negative job counters are rejected, invalid lifecycle states are rejected, and embeddings with dimensions other than 1536 are rejected.
- [ ] Run the focused tests and confirm they fail for the missing validation/schema behavior.
- [ ] Implement the minimal schemas and validation helpers.
- [ ] Add repository-side guards so direct internal calls cannot change a file chunk’s owner relationship or write invalid vectors/state.
- [ ] Run the focused tests and the existing contract/status tests.
- [ ] Commit as `security: constrain client-controlled state and ownership fields`.

### Task 2: Explicit ownership and admin parent-child checks

**Files:**
- Create: `backend/repositories/ownership.py`
- Modify: `backend/repositories/file_job.py`
- Modify: `backend/repositories/file_chunk.py`
- Modify: `backend/api/v1/endpoints/file_jobs.py`
- Modify: `backend/api/v1/endpoints/file_chunks.py`
- Modify: `backend/tests/test_security_contracts.py`

**Interfaces:**
- Produces `require_owned_file(session, user_id, file_id) -> UserFile` and `require_file_relationship(session, file_id, related_file_id) -> None` with safe not-found semantics.
- Admin routes return `404` for a missing or mismatched parent/child relationship rather than operating on an unrelated object.

- [ ] Write failing repository/API tests for mismatched file/chunk IDs, missing parent files, and non-admin access to all data routes.
- [ ] Run focused tests and observe the expected failures.
- [ ] Implement reusable ownership/relationship queries using SQLAlchemy predicates.
- [ ] Apply them to job and chunk creation, reads, updates, and deletes.
- [ ] Run focused tests plus the full backend test suite available in the Compose test environment.
- [ ] Commit as `security: enforce explicit object ownership boundaries`.

### Task 3: Canonical storage path validation and safe provisioning

**Files:**
- Create: `backend/core/storage_paths.py`
- Modify: `backend/repositories/minio.py`
- Modify: `backend/repositories/filestore.py`
- Modify: `backend/models/user_filestore.py`
- Create or modify: `backend/tests/test_storage_security.py`

**Interfaces:**
- Produces `normalize_user_storage_path(path: str, *, allow_empty: bool = False) -> str`.
- `get_user_bucketstore()` becomes concurrency-safe and does not create resources from ordinary read-only structure calls unless provisioning is explicitly requested.

- [ ] Write failing tests for traversal, absolute paths, Windows separators, empty/root deletion, repeated separators, and safe nested paths.
- [ ] Run focused tests and observe failures.
- [ ] Implement one canonical path normalizer and use it for upload, folder creation, rename, and deletion.
- [ ] Add/verify a unique constraint for `UserFileStore.user_id` and handle concurrent insert conflicts by re-reading the row.
- [ ] Separate explicit provisioning from read-only lookup.
- [ ] Run focused storage tests and existing path contract tests.
- [ ] Commit as `security: centralize storage path and provisioning validation`.

### Task 4: Idempotent file-ingestion state transitions

**Files:**
- Modify: `backend/models/file_job.py`
- Modify: `backend/repositories/file_job.py`
- Modify: `backend/repositories/filestore.py`
- Modify: `backend/repositories/task_queue.py`
- Create or modify: `backend/tests/test_ingestion_consistency.py`
- Create: `backend/core/ingestion_states.py`

**Interfaces:**
- Produces validated lifecycle transition helpers and idempotent job lookup/creation keyed by file ID plus job type.
- Repeated enqueue requests return the existing active job/task rather than creating duplicate ingestion jobs.

- [ ] Write failing tests for duplicate upload/job creation, invalid state transitions, worker enqueue retry, and cleanup of a file whose job was already created.
- [ ] Run focused tests and observe failures.
- [ ] Add a database uniqueness constraint/migration only if required by the existing schema design; validate it in a disposable PostgreSQL database, never the live database.
- [ ] Implement state transition validation, idempotent job creation, and compensating cleanup.
- [ ] Run focused ingestion tests and the complete backend suite.
- [ ] Commit as `stability: make file ingestion idempotent and recoverable`.

### Task 5: Runtime and regression verification

**Files:**
- Modify: `backend/tests/test_auth_contract.py`
- Modify: `backend/tests/test_contracts.py`
- Create: `docs/security/scrappy-hardening-verification.md`

- [ ] Add malformed auth-service response tests, cross-user cache isolation tests, and bounded pagination tests.
- [ ] Build the backend Compose image using the canonical remote checkout.
- [ ] Start only the required disposable test services with explicit temporary environment values; do not reuse live application credentials or live database volumes.
- [ ] Run the full backend test suite, syntax checks, and targeted static scans for interpolated SQL.
- [ ] If runtime environment is still unavailable, record the exact blocker and preserve passing static/unit verification rather than claiming live validation.
- [ ] Commit as `test: document Scrappy hardening verification`.

### Final review

- [ ] Recheck branch, worktree, diff, and commit scope on the remote host.
- [ ] Review all changed code for ownership predicates, schema boundaries, transaction behavior, and secret exposure.
- [ ] Run the final verification command and record exact results.
- [ ] Do not push or deploy without separate authorization.
