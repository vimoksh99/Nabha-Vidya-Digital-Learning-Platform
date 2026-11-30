# Nabha Vidya — Digital Learning Platform for Rural School Students

A full-stack, offline-ready, bilingual (English / ਪੰਜਾਬੀ / हिन्दी) EdTech web platform tailored for rural government schools in the **Nabha block, Patiala district, Punjab**. Built with **Node.js, Express, SQLite (`node:sqlite`), JWT RBAC**, and a **Service Worker-backed SPA**.

## Key Features

- **Bilingual & Rural-Contextualized Curriculum**: Courses in Digital Literacy, Agricultural Mathematics, Sustainable Science, English Communication, and Coding & Logic with Gurmukhi translations and Nabha village examples.
- **Offline-First Architecture**: Downloadable JSON course bundles (`/api/v1/courses/:id/offline-bundle`), Service Worker caching (`public/sw.js`), offline completion queue, and batch sync (`/api/v1/progress/sync`).
- **Interactive Activity Lab**: Server-validated Matching pairs, Fill-in-the-Blanks, Flashcards, and JavaScript Logic Labs.
- **Timed Auto-Graded Assessments**: Answer keys and explanations are stripped on `GET /api/v1/assessments/:id` and graded strictly server-side on submission with automatic countdown submission.
- **Gamification & Certificates**: Idempotent XP awards, study streaks, achievement badges, and printable Certificates of Digital Excellence.
- **Educator Studio (RBAC)**: Role-protected (`teacher`, `admin`) analytics, student progress inspection, course/lesson authoring, assessment builder, and security audit logs.
- **Telemetry & Audit API**: Real-time HTTP request profiler, prepared-statement SQL query timings, and SQLite table counts exposed at `/api/v1/analytics/telemetry`.

## Tech Stack

- **Runtime**: Node.js `v22+` / `v24` (uses built-in `node:sqlite` `DatabaseSync` and `node:test`)
- **Backend**: Express 4, Helmet, CORS, Cookie Parser, `bcryptjs`, `jsonwebtoken`
- **Frontend**: Vanilla ES6 SPA, Custom CSS Design System, SVG Charts, Service Worker PWA

## Getting Started

1. **Install dependencies** (if not already installed):
   ```bash
   npm install
   ```
2. **Seed the SQLite database** (optional — the app auto-seeds on first boot if empty):
   ```bash
   npm run seed
   ```
3. **Start the server**:
   ```bash
   npm start
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Demo Accounts

| Role | Name | Email | Password |
| :--- | :--- | :--- | :--- |
| Student (Class 8) | Simranpreet Kaur | `simran@nabhavidya.in` | `Nabha@2026` |
| Student (Class 9) | Harpreet Singh | `harpreet@nabhavidya.in` | `Nabha@2026` |
| Teacher (STEM) | Gurpreet Singh Gill | `gurpreet.teacher@nabhavidya.in` | `Teacher@2026` |
| Block Admin | Dr. Navjot Sharma | `coordinator@nabhavidya.in` | `Admin@2026` |

## Scripts

- `npm start` — Start the production Express server on `PORT` (default `3000`)
- `npm run dev` — Start in watch mode
- `npm run seed` — Reset and re-seed the SQLite database
- `npm test` — Run automated API integration tests (`tests/api.test.js`)

## API Overview (`/api/v1`)

- `GET /health` — Service health status
- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/preferences`
- `GET /schools`, `POST /schools` *(Teacher/Admin)*
- `GET /courses`, `GET /courses/:id`, `GET /courses/:id/offline-bundle`, `POST /courses` *(Teacher/Admin)*, `POST /courses/:id/lessons` *(Teacher/Admin)*, `POST /courses/lessons/:lessonId/complete`
- `GET /activities`, `POST /activities/:id/submit`
- `GET /assessments`, `GET /assessments/:id`, `POST /assessments/:id/submit`, `POST /assessments` *(Teacher/Admin)*
- `GET /progress/me`, `GET /progress/student/:id` *(Teacher/Admin)*, `POST /progress/sync`
- `GET /analytics/public-pulse`, `GET /analytics/overview` *(Teacher/Admin)*, `GET /analytics/telemetry`
