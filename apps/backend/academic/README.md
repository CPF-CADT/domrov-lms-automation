# Academic Service

The Academic Service owns classes, teams, assignments, rubrics, resources, and
submissions. It connects only to `academic_db`; user IDs are external Auth
identifiers carried in validated JWT claims. It never imports Auth entities or
queries the Auth database.

## Local development

```bash
cp .env.example .env
npm install
npm run build
npm test
npm run migration:run
npm start
```

The REST base path is `/api/academic`. A submission is persisted before the
optional asynchronous evaluation event is published. Configure the RabbitMQ
connection and event exchange instead of a direct AI service URL.
when the AI service endpoint is available; otherwise an AI-enabled submission
remains `pending` with a generated evaluation ID.

The service uses `USER_SERVICE_URL` (default `http://user-service:3001`) for
profile lookups and `USER_SERVICE_TIMEOUT_MS` (default `3000`) for its request
timeout. It does not use `AUTH_DATABASE_URL` or connect to the User Service
database.
