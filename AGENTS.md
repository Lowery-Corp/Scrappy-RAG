# Repository guidance

Scrappy has a React/Vite frontend in `frontend/` and a FastAPI backend in `backend/`. The local stack is defined in `docker-compose.yaml`.

## Working in this repository

- Keep frontend API calls in `frontend/src/services/` and backend HTTP routes in `backend/api/v1/endpoints/`.
- Put backend database and provider logic in `backend/repositories/`; request and response contracts belong in `backend/schemas/`.
- The chat page is `frontend/src/pages/DocumentChat.jsx`. Its UI components are in `frontend/src/components/documentChat/`.
- Chat model choices come from `GET /api/v1/models`. Local/proxy models use their proxy IDs; direct OpenAI models use the `openai:` prefix. Only list models returned by the configured providers.
- Keep production model providers separate: `LITE_LLM_BASE_URL` and `LITE_LLM_API_KEY` connect to the local LiteLLM proxy; `OPENAI_API_URL` must point to the direct OpenAI API and `OPENAI_API_KEY` must be a real OpenAI API key. Never set either `OPENAI_API_*` variable to the LiteLLM URL or key in a Compose override or deploy workflow. The production `backend/.env` supplies direct OpenAI credentials. Check the effective backend environment mapping when changing deployment configuration, without printing secret values.
- Document retrieval uses each file's recorded embedding model. The chat UI does not offer a manual embedding model selector.
- Embedding providers live in `backend/repositories/local_models.py` and `backend/repositories/openai.py`; `backend/repositories/model_repository.py` aggregates the catalog and routes queries. The Async Worker Service has matching local, OpenAI, and aggregate repositories. Keep upload selection, worker routing, saved per-file provider/model/dimensions/chunk totals/token totals/timestamps, and chat retrieval aligned. New chunks keep native dimensions; chat supports older padded vectors by checking stored dimensions.
- Keep credentials in ignored `.env` files. Do not print keys or copy their values into documentation or tests.
- Update `README.md`, `APP_STRUCTURE_BLUEPRINT.md`, or `SERVICES_AND_TECHNOLOGIES.md` when changing documented behavior. Keep this `AGENTS.md` tracked so its deployment guidance travels with the repository.

## Checks

- Frontend: `cd frontend && npm run lint && npm run build && npm test`
- Focused chat backend tests: `cd backend && PYTHONDONTWRITEBYTECODE=1 python -m unittest tests.test_chat_rag tests.test_openai_direct -q`
- Run broader backend tests with `python -m pytest` when pytest is installed.
