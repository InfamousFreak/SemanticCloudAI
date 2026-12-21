# Raspberry Pi Document Cloud

A self-hosted semantic document cloud stack using FastAPI, Celery, Redis, Postgres, and local Hugging Face models.

## Setup & Run

1.  **Set your keys**: copy `.env.example` to `.env` and replace the placeholders.
2.  **Start the stack**:
    ```bash
    docker compose up -d --build
    ```
    The first run downloads several GB of models. Follow it with `docker compose logs -f worker`.
3.  **Open the web UI** at `http://localhost:8000` and paste your key under **API key**.
    The API docs are at `http://localhost:8000/docs`.

## Usage

Every request needs an `X-API-Key` header. The key decides which user's documents you see.

### Upload a Document
```bash
curl -X POST "http://localhost:8000/upload" \
  -H "X-API-Key: <your-key>" \
  -F "file=@/path/to/my_document.pdf"
```
The file is processed in the background.

### Search Documents
```bash
curl -X POST "http://localhost:8000/query" \
  -H "X-API-Key: <your-key>" \
  -F "query_text=Find me the invoice for electric bill"
```

## Directory Structure
- `app/`: Source code.
- `app/uploads`: Mapped to Docker volume `monitor_data`. To use an external HDD on your Pi, update `docker-compose.yml`:
  ```yaml
  volumes:
    monitor_data:
      driver: local
      driver_opts:
        type: none
        o: bind
        device: /mnt/my_external_drive/uploads
  ```
