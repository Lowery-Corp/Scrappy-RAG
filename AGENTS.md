# Repository guidance

Scrappy has a React/Vite frontend in `frontend/` and a FastAPI backend in `backend/`. The local stack is defined in `docker-compose.yaml`.
The deployed development environment is https://dscrappy.johnmgrubbs.io/ and the production environment is https://scrappy.johnmgrubbs.io/.

## Working in this repository

- Keep frontend API calls in `frontend/src/services/` and backend HTTP routes in `backend/api/v1/endpoints/`.
- Put backend database and provider logic in `backend/repositories/`; request and response contracts belong in `backend/schemas/`.
- The chat page is `frontend/src/pages/DocumentChat.jsx`. Its UI components are in `frontend/src/components/documentChat/`.
- Chat model choices come from `GET /api/v1/models`. Local/proxy models use their proxy IDs; direct OpenAI models use the `openai:` prefix. Only list models returned by the configured providers.
- Keep production model providers separate: `LITE_LLM_BASE_URL` and `LITE_LLM_API_KEY` connect to the local LiteLLM proxy; `OPENAI_API_URL` must point to the direct OpenAI API and `OPENAI_API_KEY` must be a real OpenAI API key. Never set either `OPENAI_API_*` variable to the LiteLLM URL or key in a Compose override or deploy workflow. The production `backend/.env` supplies direct OpenAI credentials. Check the effective backend environment mapping when changing deployment configuration, without printing secret values.
- Document retrieval uses each file's recorded embedding model. The chat UI does not offer a manual embedding model selector.
- Production Scrappy submits document jobs to the private worker at `http://100.92.3.100:8001`; the worker calls production Scrappy at `http://100.101.118.49:8010` and Vaults at `http://100.97.236.10:8002`. Pin and verify these routes in production Compose overlays instead of inheriting development URLs from `.env`. Check connectivity from the running containers during deployment. A successful file upload can still have `processing_status=pending`; surface it in the UI and preserve the retry path using the file's saved embedding model.
- Gate production deployment on Scrappy `/api/v1/health/ready` and worker `/health/ready`; a liveness response does not establish that PostgreSQL is available. Keep production disk diagnostics free of credentials. When the Scrappy node is low on space, remove only unused Scrappy application images after excluding every image referenced by a container.
- An empty chat file selection retrieves no documents. Keep the displayed selection count and retrieval scope aligned. Bound the number of retrieved excerpts across all embedding models, including older padded vectors.
- The file store browses `GET /api/v1/blob/folder` with pagination. Keep responses scoped to the requested folder and metadata for its visible files. Preserve case and relative paths for folder uploads; reject duplicate storage paths without replacing the existing object. Do not use position-based IDs for file selection.
- Embedding providers live in `backend/repositories/local_models.py` and `backend/repositories/openai.py`; `backend/repositories/model_repository.py` aggregates the catalog and routes queries. The Async Worker Service has matching local, OpenAI, and aggregate repositories. Keep upload selection, worker routing, saved per-file provider/model/dimensions/chunk totals/token totals/timestamps, and chat retrieval aligned. New chunks keep native dimensions; chat supports older padded vectors by checking stored dimensions.
- The worker must reject PDFs with no extractable text, mark their file and job failed, and use a plain text fallback when layout based Markdown extraction returns empty for a readable PDF. A file marked complete must have at least one chunk and a recorded embedding dimension.
- Keep credentials in ignored `.env` files. Do not print keys or copy their values into documentation or tests.
- Cache successful non-auth data GET responses in Redis for one hour using user or admin scoped keys. Invalidate affected keys after writes, including worker updates and agent replies. Keep auth and health endpoints uncached; do not cache failed model catalog requests.
- When a cached API response gains or changes fields needed by the frontend, increment `CACHE_PREFIX` in `backend/cache/app_cache.py` so production does not serve the old response shape for an hour after deployment.
- Treat Redis as an optional cache: cache operations must fall back to source data during outages, and readiness must check PostgreSQL. The chat stream client requires a `done` event; interrupted streams should surface an error. Production Uvicorn must run without `--reload`.
- Carry a cache read's namespace generation into its write; advance the generation after object mutations. Keep chat list ordering and pagination on `(created_at, conversation_id)` and use independent loading for chats and files. Update the stored bucket tree incrementally for normal mutations; keep full Sync as a recovery action.
- Update `README.md`, `APP_STRUCTURE_BLUEPRINT.md`, or `SERVICES_AND_TECHNOLOGIES.md` when changing documented behavior. Keep this `AGENTS.md` tracked so its deployment guidance travels with the repository.

## Checks

- Frontend: `cd frontend && npm run lint && npm run build && npm test && npm run test:ui` (install Chromium with `npx playwright install chromium` first). The deploy workflow runs `test:live` against the public production frontend after deployment with `SCRAPPY_LIVE_MOCK_AUTH=1` to simulate the anonymous session check; production backend access is restricted to the production frontend, and the deploy job checks backend health internally. A manual `test:live` run without the mock flag uses the real session endpoint when access is permitted.
- Focused chat backend tests: `cd backend && PYTHONDONTWRITEBYTECODE=1 python -m unittest tests.test_chat_rag tests.test_openai_direct -q`
- Run the full backend suite with `cd backend && PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m pytest -q -p no:cacheprovider`. The project virtual environment already includes pytest.
- Registration coverage: `cd backend && PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m pytest -q -p no:cacheprovider tests/test_registration_route.py`; the external authentication service is mocked. The browser suite covers the form and its error paths.
