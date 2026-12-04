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

## Исследование и пересмотр проекта

В исследовании доступны план, проверка вопросов, учебный респондент и разбор реальных интервью с цитатами.
Панель **«Источники и пересмотр»** предлагает связанные изменения целей, Canvas и бэклога. До принятия пакета данные не меняются; есть отклонение и отмена применения, а устаревшие предложения блокируются.

[Сценарий демо, устройство и проверки](docs/review-and-demo.md) · [20 примеров для оценки поведения](evals/README.md).

Запуск автоматических проверок: `python -m pytest tests -q` из backend после установки requirements-dev.txt; `npm test`, `npm run lint`, `npm run build` из frontend. Для исследования и пересмотра выключите VITE_USE_MOCKS.
