# TicketMaster Lite

Express and TypeScript API for event listings and ticket purchases. MongoDB transactions need a replica set or sharded cluster. The included Compose service initializes a local single-node replica set on port 27018.

## Local setup

Use Node.js 22, Docker Compose and OpenSSL. From a fresh checkout run these commands to create a local configuration with random signing keys.

```sh
npm ci
umask 077
sed -e "s/^ACCESS_TOKEN_SECRET=.*/ACCESS_TOKEN_SECRET=$(openssl rand -hex 32)/" \
    -e "s/^REFRESH_TOKEN_SECRET=.*/REFRESH_TOKEN_SECRET=$(openssl rand -hex 32)/" .env.example > .env
docker compose up -d --wait
npm run build
npm test
npm start
```

The API listens on http://localhost:8000. Set PORT=8001 if the wallet already uses port 8000. The integration tests use temporary databases on the local replica set, regardless of the application URI. Stop MongoDB with `docker compose stop`.

## Booking flow

All paths start with `/api/v1`. Send JSON and use the login cookie or a bearer token for authenticated requests.

1. POST `/users/registerUser` with username, email, password and role (ORGANIZER or BUYER). POST `/users/login` with username and password.
2. As an organizer, POST `/events/createEvent` with name, future ISO date, price and integer totalCapacity.
3. GET `/events/getEvents` and read the event's `_id`.
4. As a buyer, POST `/tickets/buyTicket` with eventId and a fresh idempotencyKey string of at least five characters. Reuse the same key when retrying that purchase.
5. GET `/tickets/getAllTickets` to see your tickets and their event names and dates.

Invalid requests return 400, unknown events return 404, and sold-out or duplicate purchases return 409. The transaction retries transient write conflicts and rolls back the seat decrement on failure.
