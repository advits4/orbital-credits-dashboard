# Orbital Copilot Usage Dashboard

This repo contains a simple backend + frontend solution for the interview task.

## Project Layout

- `backend/` FastAPI service with the `/usage` endpoint.
- `frontend/` React dashboard (Vite) that consumes `/usage`.

## Running Locally

### Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

The frontend reads `VITE_API_URL` if you want to point it somewhere other than `http://localhost:8000/usage`.

## API Contract

`GET /usage`
```json
{
  "usage": [
    {
      "message_id": 1000,
      "timestamp": "2024-04-29T02:08:00Z",
      "report_name": "Tenant Obligations Report",
      "credits_used": 79
    }
  ]
}
```

`report_name` is omitted when the message has no valid report ID.

## Sorting URL State

The UI encodes multi-column sorting in the URL so the view can be shared.
Example:
```
?sort=report_name:asc,credits_used:desc
```

Pagination state is encoded as well:
```
?page=2&pageSize=10
```

## Tech Choices & Reasoning

### Monorepo Layout (backend/ + frontend/)
- Keeps setup simple for reviewers (one repo, one README).
- Easier local development and shared context.
- Separate repos add overhead without adding value for this small task.

### Frontend: React + Vite 
- To avoid unnecessary complexity, I have used Vite as it is fast, minimal, and perfect for a single-page dashboard.

### Backend: FastAPI
- Clean, Pythonic, and quick to implement the required `/usage` endpoint.

### No Caching (for now)
- Usage/billing data should be fresh and accurate on each request.
- Caching introduces invalidation complexity that is not required for the task.
- Live fetch is simpler and easier to reason about during review.

### Testing (skipped)
- To keep scope tight, tests are deferred.


### Open for further discussions