# Scrappy

Scrappy is a full-stack document workspace for uploading user files, tracking their four-state lifecycle, and using complete documents as context in AI-assisted chat conversations. The app is currently under active development, but the main user-facing flows are in place: authenticated access, a file store, document chat, admin-oriented metadata endpoints, and an About landing page that explains the product and structure.

## Deployed Environments

| Environment | URL |
| --- | --- |
| Development | [dscrappy.johnmgrubbs.io](https://dscrappy.johnmgrubbs.io/) |
| Production | [scrappy.johnmgrubbs.io](https://scrappy.johnmgrubbs.io/) |

The local Docker Compose URLs below are for running Scrappy on your own machine.

## Current App Status

### User Experience
- After login, the app returns to the requested protected route when one was saved; otherwise it opens About. The authenticated Scrappy brand link opens About.
- Unknown frontend routes redirect to `/about`.
- The top navigation groups the app links beside the Scrappy brand, with the user account action on the right.
- `Welcome, {username}` is a clickable button that routes to the landing page.
- The standalone Home page is no longer used by the router; `/` and `/home` render About.
- About now leads with the upload-to-answer workflow and directs signed-in users to the file store or chat. Visitors see account creation and a workflow overview.
- The interface uses black and charcoal surfaces, orange actions, and cream text and secondary accents across navigation, account pages, the file store, and document chat. Status and error messages retain distinct colors.
- Account, file store, chat, and access pages follow About's visual structure: open page introductions, clear heading hierarchy, warm dividers, and compact controls around task content.

### File Store
- Users can upload files into a protected file store.
- Files are stored in MinIO-compatible object storage using a per-user bucket naming pattern.
- File metadata is stored in PostgreSQL in `app.user_file`.
- Folder/bucket structure is stored in `app.user_filestore`.
- If a user loads the file store and does not yet have a file store record, the backend now creates the bucket/store record and returns an empty structure instead of failing the page load.
- The file store page shows persisted file metadata including status and size.
- Folder browsing uses paginated `GET /api/v1/blob/folder` responses (100 entries per page); **Load more files** requests the next page. Search filters the loaded entries. Folder uploads preserve nested paths. Uploading an existing path returns a conflict, leaving the existing file intact.
- File statuses render as colored badges:
  - `uploaded`: blue
  - `processing`: amber
  - `complete`: green
  - `failed`: red
  - unknown statuses: gray

### Document Chat
- Users can create and revisit document chat conversations.
- The chat sidebar opens at the newest conversations and loads older pages when scrolled to the top. Message requests are tied to the active conversation so late responses do not replace another chat's thread.
- The chat file sidebar only shows files with status `complete`.
- The chat file sidebar's Upload link opens `/store`.
- Each chat message searches completed chunks from selected files. An empty selection retrieves no documents. Queries use each file's recorded embedding model, with the configured default for older files without one. Chat checks stored chunk dimensions and zero-pads shorter query embeddings when needed for older padded vectors. Retrieval includes at most eight excerpts total; those excerpts and the user's message go to the selected chat model.
- The sidebar still filters selectable files to PDFs.
- Conversations can retain selected file IDs as relevant context.
- Streaming chat message support exists through the frontend conversation services and backend conversation endpoints.
- The chat client requires the stream completion event and reports interrupted responses as errors.
- Chat history loads older pages with a creation-time cursor, and chat and file lists can load independently when one service fails.
- Chat search and bulk selection cover loaded conversations. Deletion asks for confirmation. Drafts and pending sends stay with their conversation; the mobile composer has a document chooser, and the thread offers **Jump to latest** when reading older messages.
- The chat list sidebar can collapse into a compact bar on desktop and mobile to leave more room for the conversation. Its collapsed state is remembered in the browser.
- The chat page presents the conversation title, selected document count, model status, and document chooser in a responsive layout. On mobile, the chooser remains reachable in the initial viewport.

### Backend and Processing
- FastAPI exposes REST routes under `/api/v1`.
- Authentication is delegated to an external auth API and stored in HTTP-only cookies.
- File uploads stage the object, then create metadata and a job in one transaction before promoting it and committing. Duplicate paths return HTTP 409. The upload response reports `processing_status` as `queued` or `pending`; a pending response is shown in the file store with a **Retry processing** action. Retrying reuses the pending job and the file's saved embedding model, so an uploaded file can be processed without deleting and uploading it again.
- File jobs, chunks, conversations, messages, query logs, and retrieval logs are modeled in the backend.
- Redis caches non-auth data GET responses and the model catalog for one hour. File, job, chunk, and conversation writes invalidate affected user or admin entries; model catalog errors are not cached. Cache outages fall back to uncached data, and readiness checks the required PostgreSQL connection. Auth and health endpoints remain uncached.
- Cache keys use namespace generations so late reads cannot refill invalidated data. The cache namespace is versioned when response fields change, preventing one hour old payloads from hiding new UI controls. File mutations update the stored bucket tree directly. The Sync button scans MinIO and adds missing file metadata to the database; imported files start in the uploaded state because they have not been ingested. Deleting a file removes its MinIO object, database metadata, and stored tree entry. Uploading the same path again is allowed after deletion.
- Production Compose runs the backend without Uvicorn's reload watcher.
- Document ingestion is submitted to the private Async Worker Service API. Production pins `OFFLOAD_API_URL` to `http://100.92.3.100:8001` in the deployment Compose overlay and verifies worker readiness from inside the backend container.
- Chat offers a chat model selector for models available through the LiteLLM proxy and, when `OPENAI_API_KEY` is configured, OpenAI chat models available to that key. The file store offers every available local embedding model and `openai:text-embedding-3-small` when that model is available to the configured OpenAI key. Selections are saved in the browser.
- Selecting a local chat model shows a warning that the model may take time to load before responding.
- The model selectors load proxy IDs from the configured LiteLLM `/v1/models` endpoint and OpenAI model IDs from every page of the OpenAI `/v1/models` endpoint. Both sources load independently; unavailable lists are reported without adding unverified models. Direct OpenAI IDs use an `openai:` prefix. `LITE_LLM_CHAT_MODEL` and `LITE_LLM_EMBEDDING_MODEL` set defaults only when present in the returned lists.
- `OPENAI_API_URL` may be the API root or end in `/v1`; the backend adds `/v1` when needed.
- In production, set `OPENAI_API_KEY` in the server's `backend/.env` to an OpenAI API key and set `OPENAI_API_URL=https://api.openai.com/v1`. The deploy workflow supplies the LiteLLM proxy settings separately. The chat menu lists only models returned by the configured OpenAI account and proxy.
- Configure `LITE_LLM_BASE_URL` (including `/v1`), `LITE_LLM_API_KEY`, `LITE_LLM_CHAT_MODEL`, and `LITE_LLM_EMBEDDING_MODEL` in the backend environment. Local model requests use that LiteLLM endpoint; direct OpenAI embeddings use `OPENAI_API_URL` and `OPENAI_API_KEY`. `LITE_LLM_CHAT_TIMEOUT_SECONDS` controls how long it waits for local chat generation.
- The upload task sends the selected `embedding_model` to the private Async Worker Service. Deploy the matching worker changes and configure its direct `OPENAI_API_KEY` for OpenAI embeddings. The worker routes to the selected provider, stores native-size chunk vectors, and saves the actual provider, model, dimensions, chunk and token totals, and processing times on the file. Apply the latest Alembic migrations before deploying the worker. Older files may lack processing details; chat uses their recorded model or the configured default and supports previously padded vectors.

## Architecture

The repository is split into two application services plus supporting infrastructure:

- **frontend** - React frontend built with Vite, React Router, Tailwind CSS, and Axios.
- **backend** - FastAPI backend using SQLAlchemy, PostgreSQL, Redis, MinIO-compatible object storage, and Alembic migrations.

## Features

### Frontend (`frontend`)
- React 19 UI with route-based pages.
- Protected routes for authenticated views.
- Role-aware admin navigation.
- About page as the product landing page.
- File store interface with drag-and-drop upload.
- File rows with status badges, file size, created date, and updated date.
- Document chat interface with conversation history.
- Chat file selector limited to complete PDF files.
- Responsive styling with Tailwind CSS and dark-mode classes.

### Backend (`backend`)
- FastAPI async API service.
- SQLAlchemy ORM models and repositories.
- PostgreSQL persistence through AsyncPG.
- Alembic database migrations.
- Redis cache connection support.
- MinIO-compatible object storage integration.
- External authentication service integration.
- File metadata, file jobs, file chunks, and conversation APIs.
- Private Async Worker API integration for document ingestion.
- Health check endpoints.

## Tech Stack

### Frontend
- React 19.2.4
- React Router 7.14.0
- Vite 8.0.1
- Tailwind CSS 4.2.2
- Axios 1.14.0

### Backend
- Python 3.14
- FastAPI 0.168.4
- Uvicorn 0.58.0
- SQLAlchemy 2.1.10
- AsyncPG 0.32.0
- Pydantic 2.14.4
- Alembic 1.20.1
- Redis client 8.2.1
- MinIO SDK 7.2.20
- HTTPX 0.29.0

### Infrastructure
- Docker and Docker Compose
- PostgreSQL 17 with pgvector image
- Redis
- External auth API when configured
- Private Async Worker Service when configured
- MinIO-compatible object storage when configured

## Getting Started

### Prerequisites
- Docker and Docker Compose
- Python 3.14+ for local backend development
- Node.js 20+ for local frontend development

### Environment Setup

Create a root `.env` for Docker Compose with PostgreSQL values:

```bash
POSTGRES_MAIN_USER=postgres
POSTGRES_MAIN_PASSWORD=postgres
POSTGRES_MAIN_DB=postgres
```

Create `frontend/.env` and point the frontend at the backend:

```bash
VITE_SCRAPPYS_SCRAPYARD_URL=http://localhost:8010
```

Create `backend/.env` with backend settings. Important variables include:

```bash
database_url=postgresql+asyncpg://...
redis_url=redis://...
auth_api_url=http://...
offload_api_url=http://...
minio_api_url=http://...
minio_root_user=...
minio_root_password=...
minio_secure=false
internal_api_username=...
internal_api_password=...
lite_llm_base_url=http://.../v1
lite_llm_api_key=...
openai_api_key=...
openai_api_url=https://api.openai.com/v1
```

### Running with Docker Compose

```bash
docker-compose up -d
```

Common local URLs:

- Frontend: `http://localhost:5176`
- Backend API: `http://localhost:8010`
- API docs: `http://localhost:8010/docs`
- PostgreSQL: `localhost:5444`
- Redis: `localhost:6380`

Stop services:

```bash
docker-compose down
```

### Local Backend Development

```bash
cd backend
pip install -r requirements.txt
alembic upgrade head
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### Local Frontend Development

```bash
cd frontend
npm install
npm run dev
```

Build the frontend:

```bash
cd frontend
npm run build
```

Run the contract tests:

```bash
cd backend
python -m unittest discover -s tests -v
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m pytest -q -p no:cacheprovider
cd ../frontend
npm test
```

Run the browser UI regression suite against an isolated, mocked API:

```bash
cd frontend
npx playwright install chromium
npm run test:ui
```

The UI command starts and stops its own Vite server. Set `SCRAPPY_UI_PORT` if port 5173 is in use, or `SCRAPPY_TEST_CHROME` to use an existing Chromium executable.

Run the read-only browser smoke test against the deployed production site:

```bash
cd frontend
SCRAPPY_LIVE_BASE_URL=https://scrappy.johnmgrubbs.io/ npm run test:live
```

The deployment workflow runs the mocked browser suite before building images and checks the public production About, account, and protected-route screens on desktop and mobile after deployment. The GitHub-hosted browser simulates only the anonymous session response because production backend access is restricted to the production frontend. The deploy job checks `/api/v1/health/ready` from inside the backend container, including its PostgreSQL connection, and checks the worker's database readiness. Its node diagnostic reports container health and reclaims only unused Scrappy application images when disk space is low. Running `test:live` manually without `SCRAPPY_LIVE_MOCK_AUTH=1` uses the real session endpoint when the caller is permitted by that access policy. Live authenticated chat and file-store workflows require a dedicated test account.

The default Compose file is development-oriented (source mounts and hot reload). For a production-style frontend build, use:

```bash
docker compose -f docker-compose.yaml -f docker-compose.production.yaml up -d --build
```

The frontend Dockerfile has development and production build targets. The production target serves the built Vite artifact directly. The production Compose override starts the backend without `--reload`. TLS and reverse-proxy routing are handled by the external Nginx gateway.

## API Endpoints

### Authentication
- `POST /api/v1/auth/login` - User login.
- `POST /api/v1/auth/logout` - User logout.
- `POST /api/v1/auth/register` - User registration plus initial user resources.
- `GET /api/v1/auth/me` - Current authenticated user.

Registration normalizes the email address and preserves the password exactly as entered. The form and backend enforce the same minimum length, letter, decimal digit, and special-character rules. If account creation succeeds but automatic sign-in fails, the form directs the user to sign in.

### File Storage
- `GET /api/v1/blob` - Get the current user bucket structure and file metadata. Creates missing user file store resources when needed.
- `GET /api/v1/blob/folder?folder_path=/&limit=100&offset=0` - Get one folder page with metadata for its visible files. The response includes `total` and `next_offset`.
- `POST /api/v1/blob/sync` - Sync the stored bucket structure and import untracked file metadata from object storage.
- `POST /api/v1/blob/upload` - Upload a file and create metadata/job records; returns the processing status and job identifiers.
- `POST /api/v1/blob/retry/{file_id}` - Resubmit a pending or failed ingestion job using the file's saved embedding model.
- `GET /api/v1/data/file?limit=50&offset=0` - Paginated admin file list.
- `DELETE /api/v1/blob/delete` - Delete a file from object storage and metadata.
- `DELETE /api/v1/blob/bulk-delete` - Delete a folder path and mark matching metadata deleted.

### File Metadata
- `GET /api/v1/file` and `GET /api/v1/file/{file_id}` - List or read the current user's file metadata.
- `GET /api/v1/data/file`, `GET /api/v1/data/file/{file_id}`, and `GET /api/v1/data/file/user/{user_id}` - Admin file metadata lookup.
- `PATCH /api/v1/data/file/{file_id}` - Update an owned file's metadata.
- `DELETE /api/v1/data/file/{file_id}` - Admin file metadata deletion.

### File Jobs
- `GET /api/v1/data/jobs/list` - Admin file job listing.
- `POST /api/v1/data/jobs`, `GET /api/v1/data/jobs/{job_id}`, and `PATCH /api/v1/data/jobs/{job_id}` - Create, read, or update a file job.

### File Chunks
- `GET /api/v1/data/file-chunks` and `GET /api/v1/data/file-chunks/{file_chunk_id}` - Admin chunk listing and lookup.
- `POST /api/v1/data/file-chunks`, `PATCH /api/v1/data/file-chunks/{file_chunk_id}`, and `DELETE /api/v1/data/file-chunks/{file_id}` - Create, update, or delete chunks.

### Conversations
- `GET /api/v1/conversations` / `POST /api/v1/conversations` - List or create conversations.
- `GET /api/v1/conversations/{conversation_id}` - Read a conversation.
- `PATCH /api/v1/conversations/{conversation_id}` - Update a conversation.
- `DELETE /api/v1/conversations/{conversation_id}` - Delete a conversation.
- `GET /api/v1/conversations/{conversation_id}/messages` - List conversation messages.
- `POST /api/v1/conversations/{conversation_id}/messages` - Create a message.
- `POST /api/v1/conversations/{conversation_id}/files/{file_id}` - Add or remove a relevant file for a conversation.
- `GET /api/v1/models` - Return available proxy and OpenAI chat models and proxy embedding models.

### Health Checks
- `GET /api/v1/health` - Basic health check.
- `GET /api/v1/health/ready` - Readiness check.
- `GET /api/v1/health/live` - Liveness check.

## Database Schema

Main PostgreSQL tables include:

- `app.user_filestore` - Per-user file store bucket and structure metadata.
- `app.user_file` - Uploaded file metadata including storage key, size, MIME type, and processing status.
- `app.file_job` - File processing job metadata.
- `app.file_chunk` - Parsed/chunked document text and embedding status.
- `app.user_conversation` - User conversation records.
- `app.conversation_message` - Conversation messages.
- `app.agent_query_log` - Agent query logging.
- `app.retrieval_log` - Retrieval logging.

Migrations live in `backend/alembic/`.

## Project Structure

```text
scrappy/
├── frontend/               # React frontend
│   ├── src/
│   │   ├── auth/           # Auth provider and session handling
│   │   ├── components/     # Shared and feature UI components
│   │   ├── layouts/        # Route layout components
│   │   ├── pages/          # Page-level views
│   │   └── services/       # Axios API wrappers
├── backend/                # FastAPI backend
│   ├── api/                # API routers and endpoint modules
│   ├── auth/               # Auth dependencies
│   ├── cache/              # Redis helpers and lifecycle
│   ├── core/               # Settings and retry helpers
│   ├── db/                 # Database base/session/dependencies
│   ├── models/             # SQLAlchemy models
│   ├── repositories/       # Data access and external integrations
│   ├── schemas/            # Pydantic request/response schemas
│   └── alembic/            # Database migrations
└── docker-compose.yaml     # Local frontend, backend, Postgres, and Redis stack
```

## Known Gaps and Notes

- The app is still under active development.
- MinIO-compatible object storage is required by the file store, but a MinIO container is not currently defined in `docker-compose.yaml`.
- External auth and the private Async Worker API must be configured for the full production-like workflow.
- File metadata identifier naming should be cleaned up so UUID and integer-ID routes are explicit.
- Folder creation and rename behavior in the UI is still mostly client-side and may need backend persistence work.

## License

MIT License - see `LICENSE` for details.
