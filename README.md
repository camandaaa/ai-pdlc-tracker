# ai-pdlc-tracker
ИИ-тренер для студенческих команд: агенты ведут проект по всему циклу — от идеи и исследования пользователей до спринтов и ретро. Хакатон УрФУ ИРИТ-РТФ, кейс AI-native PDLC.

## Как запустить

Нужны Python 3.11+ и Node.js 20+.

**Бэкенд**
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # указать LLM_API_KEY, при необходимости LLM_BASE_URL и LLM_MODEL
uvicorn app.main:app --reload
```

**Фронтенд**
```bash
cd frontend
npm install
npm run dev
```

Приложение откроется на http://localhost:5173, запросы к `/api` проксируются на бэкенд (порт 8000).
Чтобы работать с фронтендом без бэкенда, создайте `frontend/.env` со строкой `VITE_USE_MOCKS=true`.

## Структура

- `backend/` — FastAPI, SQLite, агенты этапов (`app/agents/`)
- `frontend/` — React + Vite + TypeScript, Tailwind
- `prompts/` — системные промпты тренера
- `knowledge/` — выжимки по методикам
- `evals/` — проверка качества ответов
- `docs/` — исследование, сценарий демо
