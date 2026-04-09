# SilkChart Workflow Engine

Crash-resilient workflow engine for multi-step AI tasks. Models a post-interview sales coaching pipeline: calendar check, transcription, MEDDIC analysis, CRM update, coaching generation, and follow-up delivery.

## Setup

```bash
cd backend && npm install && cd ../frontend && npm install
```

**Run the app** (two terminals):

```bash
cd backend && npm run start:dev     # API on :3000
cd frontend && npm run dev          # UI on :5173
```

**Run tests:**

```bash
cd backend && npm run test:e2e
```

## Data Model

Three persisted types and one runtime type:

```
WorkflowRun           # One JSON file per run (data/{id}.json)
├── id                # UUID
├── status            # running | completed | failed | paused
├── currentStepIndex  # Pointer to active step
├── steps[]           # Array of StepState
├── context           # WorkflowContext — accumulated data flowing between steps
├── createdAt
└── updatedAt

StepState             # Per-step execution record
├── name              # e.g. 'transcribeCall'
├── status            # pending | running | completed | failed
├── attempts          # Times executed so far
├── maxRetries        # Retry cap (0 for fatal-classified steps)
├── error?            # Error message if failed
├── errorType?        # 'transient' | 'fatal'
├── result?           # Step output data
├── startedAt?
└── completedAt?

WorkflowContext       # Data passed between steps (accumulated)
├── interviewId
├── repName
├── calendarEvent?    # ← checkCalendar output
├── transcript?       # ← transcribeCall output
├── playbookScore?    # ← analyzePlaybook output
├── crmRecordId?      # ← updateCRM output
├── coachingSummary?  # ← generateCoaching output
└── followUpStatus?   # ← sendFollowUp output

StepDefinition        # Runtime only — not persisted
├── name
├── errorType         # Declared by the step author
├── maxRetries
└── execute()         # (context) → Partial<WorkflowContext>
```

## Design Decisions

**Single JSON file per workflow.** The entire run state — steps, attempts, errors, context — lives in one file. Resume is a file read: load it, find the first non-completed step, continue. No database, no transaction log replay.

**Atomic writes.** State is written to a `.tmp` file then renamed. If the process dies mid-write, the previous valid file remains intact.

**Context accumulation.** Each step receives the full context and returns a partial update. The orchestrator merges the result before running the next step. This makes data dependencies explicit — step 3 can only use `transcript` if step 2 produced it.

**StepState vs StepDefinition.** State (attempts, errors, timestamps) is persisted. Logic (the execute function, retry policy) is not. This keeps the JSON clean and lets step implementations evolve without migrating in-flight data.

**Four statuses, not two.** `paused` means "transient retries exhausted, try again later" (e.g., rate-limited API). `failed` means "fatal, something is fundamentally wrong" (e.g., corrupt data). Both show a Resume button in the UI, but the distinction signals the nature of the failure.

**Error classification at the step level.** Each step declares whether its errors are transient or fatal. The orchestrator doesn't guess — the step author knows whether their operation is retryable.

**WebSocket with polling fallback.** Socket.io pushes `workflow:update` events on every state change. If the WebSocket drops, the frontend automatically polls `GET /api/workflows` every 2s until it reconnects.

## What I'd Add if I had more time

- **Concurrency guard.** No lock prevents two resume calls from racing on the same workflow. Add a file lock or in-memory mutex keyed by workflow ID.
- **Idempotency keys.** If `updateCRM` succeeds but the process crashes before persisting, resume re-executes it. Per-step idempotency keys would prevent duplicate side effects.
- **Workflow versioning.** If step definitions change between crash and resume, the engine silently runs new logic on old state. A version field would catch this.
- **Parallel steps.** Some steps are independent (e.g., `updateCRM` and `generateCoaching`). A DAG model with `dependsOn` would allow concurrent execution.
- **Persistent backoff state.** The exponential backoff timer lives in memory. A `nextRetryAt` timestamp in the JSON would survive crashes.
- **Observability.** Structured logs with correlation IDs, step duration metrics, failure rate dashboards.
- **Dead letter queue.** Chronically failing workflows should be moved out of the main list and trigger operator alerts.

## API

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/workflows` | Start workflow. Body: `{ "repName": "string" }` |
| `GET` | `/api/workflows` | List all runs |
| `GET` | `/api/workflows/:id` | Get one run |
| `POST` | `/api/workflows/:id/resume` | Resume a paused/failed run |

WebSocket: connect via Socket.io to `/`. Server emits `workflow:update` with `{ workflowId, run }`.

## Tests

| Test | Proves |
|------|--------|
| Happy path | All 6 steps complete in sequence |
| Transient retry | Step fails twice, succeeds on 3rd attempt via exponential backoff |
| Fatal stop | Fatal error halts workflow immediately, no retries, error reported |
| Resume after crash | Completed steps keep original timestamps (not re-executed), failed step re-runs |
| Pause + resume | Retries exhaust, workflow pauses, manual resume completes it |
