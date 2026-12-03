# MakeMeFitter Backend — Memory & Progress Tracker

## Project Overview
AI-powered personal fitness intelligence system. Backend built with Node.js/Express, PostgreSQL, Redis.

## Architecture Decisions
- **Stack:** Node.js + Express, PostgreSQL, Redis, JWT auth
- **Principle:** Deterministic First, AI Second — LLMs never calculate math directly

---

## Sprint 1: Foundation, Onboarding & Normalized Exercise Library

### BE-101: Authentication & JWT Service
- **Status:** ✅ COMPLETED
- **Requirements:**
  - Signup, Login endpoints
  - Refresh token rotation
  - OAuth (Google/Apple) — placeholder/scaffolding for now
  - Passwords hashed via bcrypt (12 salt rounds)
  - JWT expires in 15m, refresh token 7d stored in PostgreSQL
- **Completed Tasks:**
  - [x] Initialize Node.js/Express project (Express, pg, bcryptjs, jsonwebtoken, etc.)
  - [x] Set up PostgreSQL with users table + refresh_tokens table
  - [x] Implement POST /api/v1/auth/signup
  - [x] Implement POST /api/v1/auth/login
  - [x] Implement POST /api/v1/auth/refresh (with token rotation — old token revoked)
  - [x] Implement POST /api/v1/auth/logout (revokes all refresh tokens)
  - [x] Implement GET /api/v1/auth/me (protected route)
  - [x] Auth middleware (Bearer token verification)
  - [x] Input validation (express-validator)
  - [x] Global error handler
  - [x] Rate limiting on API routes
  - [x] End-to-end testing — **19/19 tests passed**
  - [x] Manual curl E2E test — all flows verified
- **Files Created:**
  - src/config/index.js, src/config/database.js
  - src/models/user.model.js
  - src/utils/jwt.utils.js
  - src/validators/auth.validator.js
  - src/middleware/auth.middleware.js, validate.middleware.js, error.middleware.js
  - src/controllers/auth.controller.js
  - src/routes/auth.routes.js
  - src/app.js, src/server.js
  - db/schema.sql (full schema for all sprints)
  - tests/auth.test.js
  - jest.config.js, .env, .env.example, .gitignore

### BE-102: User Profile & Fitness Goal API
- **Status:** ✅ COMPLETED
- **Requirements:**
  - Create `POST/GET/PATCH /api/v1/profile` to store training age, preferred units (`kg`/`lbs`), and primary goals.
  - Protected endpoints requiring JWT authentication.
- **Completed Tasks:**
  - [x] Implemented `updateProfile` in `src/models/user.model.js` supporting dynamic field updates and timestamp updating
  - [x] Implemented `src/validators/profile.validator.js` with express-validator checks (`experienceLevel`, `unitPref`, `primaryGoal`, `trainingAgeMonths`, etc.)
  - [x] Implemented `src/controllers/profile.controller.js` (`getProfile`, `saveProfile`, `patchProfile`)
  - [x] Created `src/routes/profile.routes.js` with authentication and validation middleware
  - [x] Registered `/api/v1/profile` in `src/app.js`
  - [x] Created `tests/profile.test.js` with 12 unit/integration test cases
  - [x] End-to-end testing — **31/31 tests passing across test suite**
  - [x] Manual live curl verification of signup, GET, POST, PATCH, and validation error flows
- **Files Created / Modified:**
  - `src/models/user.model.js` (added `updateProfile`)
  - `src/validators/profile.validator.js` (created)
  - `src/controllers/profile.controller.js` (created)
  - `src/routes/profile.routes.js` (created)
  - `src/app.js` (registered profile routes)
  - `tests/profile.test.js` (created)


### BE-103: Normalized Exercise Database & Search API
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Seed PostgreSQL with 300+ standardized exercises (Barbell Bench Press, Dumbbell Incline Press, etc.) with muscle mappings
  - Build `GET /api/v1/exercises?search=&muscle=&equipment=`
- **Completed Tasks:**
  - [x] Generated and seeded 313 standardized exercises in `db/seed_exercises.sql` across 17 muscle groups and 11 equipment types
  - [x] Implemented `ExerciseModel` in `src/models/exercise.model.js` supporting full-text search, muscle/equipment/unilateral filters, pagination, distinct muscle group list, and distinct equipment type list
  - [x] Implemented query parameter validation in `src/validators/exercise.validator.js`
  - [x] Implemented controller endpoints in `src/controllers/exercise.controller.js`
  - [x] Configured routes in `src/routes/exercise.routes.js`
  - [x] Mounted `/api/v1/exercises` in `src/app.js`
  - [x] Added `db:seed` script in `package.json`
  - [x] Created `tests/exercise.test.js` with 13 test cases — **all passed**
  - [x] Ran full test suite — **44/44 tests passing across all suites**
  - [x] Live curl E2E verification of search, filters, pagination, metadata, and single ID fetch
- **Files Created / Modified:**
  - `db/generate_exercises.py` (generator script)
  - `db/seed_exercises.sql` (313 standardized exercises seed file)
  - `src/models/exercise.model.js` (created)
  - `src/validators/exercise.validator.js` (created)
  - `src/controllers/exercise.controller.js` (created)
  - `src/routes/exercise.routes.js` (created)
  - `src/app.js` (registered `/api/v1/exercises`)
  - `package.json` (added `db:seed` script)
  - `tests/exercise.test.js` (created)
  - `api-docs-be103.md` (documentation artifact)

> **Sprint 1 Complete:** All Sprint 1 backend tickets (BE-101, BE-102, BE-103) are fully implemented and verified!

---

## Sprint 2
### BE-201: Custom Routine CRUD API
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Build endpoints to create, update, and fetch reusable workout templates (`routines` and `routine_exercises`).
  - Support routine details (name, description) and structured exercise items (order, target sets, target reps, rest seconds, notes).
- **Completed Tasks:**
  - [x] Added `routines` and `routine_exercises` tables to `db/schema.sql` and created tables in PostgreSQL
  - [x] Implemented `src/models/routine.model.js` supporting transactional create/update, user isolation, cascading deletes, and enriched exercise joins
  - [x] Implemented input validations in `src/validators/routine.validator.js`
  - [x] Implemented controller endpoints (`createRoutine`, `listRoutines`, `getRoutineById`, `updateRoutine`, `deleteRoutine`) in `src/controllers/routine.controller.js`
  - [x] Created `src/routes/routine.routes.js` with authentication and mounted at `/api/v1/routines` in `src/app.js`
  - [x] Created `tests/routine.test.js` with 17 test cases covering auth, validation, isolation, CRUD, and cascades
  - [x] Ran full test suite — **61/61 tests passing across all test suites**
  - [x] Performed live curl end-to-end verification (signup -> create routine with 2 exercises -> list -> get by ID -> update -> delete -> verify 404)
  - [x] Generated FE API documentation in `api-docs-be201.md`
- **Files Created / Modified:**
  - `db/schema.sql` (added routines & routine_exercises schema)
  - `src/models/routine.model.js` (created)
  - `src/validators/routine.validator.js` (created)
  - `src/controllers/routine.controller.js` (created)
  - `src/routes/routine.routes.js` (created)
  - `src/app.js` (registered `/api/v1/routines`)
  - `tests/routine.test.js` (created)
  - `api-docs-be201.md` (created)

### BE-202: Active Workout Session & Set Logging API
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Build `POST /api/v1/workouts` to commit completed workouts in a single database transaction.
  - Build `GET /api/v1/exercises/:id/history` to pre-fill previous session weights/reps (ghost values).
  - Build `GET /api/v1/workouts` (list past sessions for authenticated user) and `GET /api/v1/workouts/:id` (detailed session with all sets and exercise metadata).
- **Completed Tasks:**
  - [x] Updated `workout_sessions` table with `name`, `deterministic_metrics JSONB`, and foreign key constraint to `routines(id)`
  - [x] Implemented `WorkoutModel` in `src/models/workout.model.js` supporting transactional commit of workout session + sets
  - [x] Implemented `getExerciseHistory` returning ghost values (previous weights/reps) and all-time PRs
  - [x] Implemented `listByUserId` with total and working set counts and date range filters
  - [x] Implemented `findById` with joined exercise names and muscle groups
  - [x] Created `src/validators/workout.validator.js`
  - [x] Created `src/controllers/workout.controller.js`
  - [x] Created `src/routes/workout.routes.js` and mounted at `/api/v1/workouts`
  - [x] Added `GET /api/v1/exercises/:id/history` to `src/routes/exercise.routes.js`
  - [x] Created `tests/workout.test.js` covering workout creation, history pre-fills, listings, and user isolation

### BE-203: Safety & Pain Flagging Logic
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Support boolean `pain_reported` and `rpe`/`rir` fields at the set level to feed downstream safety checks.
  - Build safety check queries/endpoints to detect:
    - High fatigue flags (e.g. RPE >= 9.5 with declining reps).
    - Active pain flags on recent exercises (`GET /api/v1/workouts/safety/flags`).
    - Exercise safety status for routine and live workout guidance.
- **Completed Tasks:**
  - [x] Validated and stored `pain_reported`, `rpe`, `rir`, and failure flags at set level
  - [x] Implemented safety analysis in `DeterministicEngine` (evaluating RPE drift, declining reps under high RPE, and pain incidents)
  - [x] Added automatic overload blocking when pain or maximal fatigue is detected
  - [x] Implemented `GET /api/v1/workouts/safety/flags` returning active pain counts, affected exercises, and actionable safety recommendations
  - [x] Comprehensive test cases in `tests/workout.test.js` and `tests/deterministicEngine.test.js`

> **Sprint 2 Complete:** All Sprint 2 backend tickets (BE-201, BE-202, BE-203) are fully implemented and verified!

---

## Sprint 3
### BE-301: Deterministic Metrics Calculation Service
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Compute Epley 1RM: $1\text{RM} = \text{Weight} \times (1 + \frac{\text{Reps}}{30})$.
  - Compute Volume Load ($\text{Weight} \times \text{Reps}$) per set, per exercise, and total session tonnage.
  - Compute Total Tonnage per primary muscle group (chest, back, quadriceps, etc.).
  - Compute week-over-week volume deltas upon workout completion.
  - Compute RPE drift and fatigue thresholds.
  - Deterministic first principle: All math calculated in pure JavaScript engine, never delegated to LLM.
- **Completed Tasks:**
  - [x] Created `src/services/deterministicEngine.js` containing pure math functions for Epley 1RM, volume load, muscle group tonnage, fatigue thresholds, and week-over-week deltas
  - [x] Integrated automatic deterministic metrics calculation and persistence upon `POST /api/v1/workouts`
  - [x] Created unit test suite `tests/deterministicEngine.test.js` with 10 test cases
  - [x] Ran full test suite — **87/87 tests passing across all 6 test suites**
  - [x] Live curl end-to-end verification of workout logging, metric persistence, exercise history, safety flags, and deletion
  - [x] Generated FE documentation artifact `api-docs-be202-be203-be301.md`

### BE-302: Progressive Overload & Plateau Detection Rule Engine
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Implement algorithmic rules:
    - *Rule A (Increase):* Target reps hit across all sets at $\text{RPE} \le 8 \rightarrow$ Recommend $+2.5\text{ kg}$ (or $+5\text{ lbs}$).
    - *Rule B (Maintain/Plateau):* Weight static or reps declining over 2 sessions with $\text{RPE} \ge 8.5 \rightarrow$ Flag plateau and recommend maintaining load.
    - *Rule C (Safety Block):* If `pain_reported == true` $\rightarrow$ Suppress overload and suggest regression/substitute.
  - Return coach target badge payload (e.g. "Coach Target: 47.5kg x 8 reps (Increase +2.5kg)") for the live workout logger.
- **Completed Tasks:**
  - [x] Implemented `OverloadEngine` in `src/services/overloadEngine.js` with algorithmic evaluation of Rules A, B, and C
  - [x] Integrated unit preference awareness (+2.5 kg vs +5 lbs)
  - [x] Connected past session analysis from `WorkoutModel.getExerciseHistory` to determine plateau vs increase vs safety block
  - [x] Implemented `GET /api/v1/analytics/overload/:exerciseId` returning coach badge payload, target metrics, and plateau/safety flags
  - [x] Created unit test suite `tests/overloadEngine.test.js` with 6 test cases

### BE-303: Analytics Charts API
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Build `GET /api/v1/analytics/overview` returning time-series data for strength progression and muscle distribution.
  - Support timeframe filtering (`7d`, `30d`, `90d`, `all`).
  - Deliver:
    - Time-series Volume Load (tonnage) for line charts
    - Estimated 1RM progression across key lifts
    - Muscle-group volume distribution and set counts for radar/bar charts
    - Summary metrics (total workouts, total volume, average RPE, consistency)
  - Build `GET /api/v1/analytics/strength/:exerciseId` for single exercise strength curve and all-time PR milestones.
- **Completed Tasks:**
  - [x] Implemented `AnalyticsModel` in `src/models/analytics.model.js` supporting SQL time-series aggregations, weekly consistency, muscle group distribution, and strength progression
  - [x] Implemented `src/validators/analytics.validator.js`
  - [x] Implemented `src/controllers/analytics.controller.js`
  - [x] Created `src/routes/analytics.routes.js` and mounted at `/api/v1/analytics`
  - [x] Created integration test suite `tests/analytics.test.js` with 11 test cases
  - [x] Ran full test suite — **104/104 tests passing across all 8 test suites**
  - [x] Live curl end-to-end verification of overload recommendations, analytics overview, and strength curves
  - [x] Generated FE documentation artifact `api-docs-be302-be303.md`

> **Sprint 3 Complete:** All Sprint 3 backend tickets (BE-301, BE-302, BE-303) are fully implemented and verified!

## Sprint 4
### BE-401: Weekly AI Report Cron Pipeline (BullMQ)
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Scheduled Sunday job that aggregates 4 weeks of deterministic metrics, builds a structured JSON context, and calls the LLM with strict guardrails (distinguish observations from hypotheses; no medical diagnoses).
  - Store weekly reports in `weekly_reports` table (`deterministic_metrics_json`, `ai_summary_markdown`, `recommendations_json`).
  - Provide endpoints:
    - `GET /api/v1/reports/weekly` (list past weekly reports for user)
    - `GET /api/v1/reports/weekly/latest` (fetch latest report)
    - `GET /api/v1/reports/weekly/:id` (fetch report by ID)
    - `POST /api/v1/reports/weekly/generate` (trigger weekly report generation, sync or async via BullMQ)
- **Completed Tasks:**
  - [x] Configured Redis client in `src/config/redis.js` supporting lazy connect and error resilience
  - [x] Implemented `WeeklyReportModel` in `src/models/weeklyReport.model.js` (4-week deterministic aggregation, safety check join, upsert with conflict handling)
  - [x] Implemented `AICoachService` with strict guardrails (observations vs hypotheses, medical disclaimers, 4-point action plan)
  - [x] Built BullMQ queue and worker in `src/queues/weeklyReportQueue.js` with retry backoff and Sunday cron schedule dispatch
  - [x] Implemented `ReportController`, `report.validator.js`, and `src/routes/report.routes.js`
  - [x] Created `tests/weeklyReport.test.js` with 11 automated test cases — **all passing**

### BE-402: "Ask Your Fitness Data" RAG/SQL-Tool Pipeline
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Build `POST /api/v1/ai/chat` allowing users to ask questions grounded in their workout history.
  - Backend fetches user's last 30–90 days of structured workout summaries, 1RM trends, volume distribution, pain flags, and injects into system prompt.
  - Return `{ answerMarkdown, contextSummary, suggestedFollowUps }`.
  - Provide pre-built prompt chips via `GET /api/v1/ai/prompts`.
- **Completed Tasks:**
  - [x] Built context retrieval pipeline in `src/services/aiChatService.js` (retrieving 30-90 days workout history, compound 1RMs, and pain flags)
  - [x] Implemented prompt templates and response synthesizer in `AICoachService.synthesizeChatResponse`
  - [x] Created `src/validators/aiChat.validator.js`, `src/controllers/aiChat.controller.js`, and `src/routes/aiChat.routes.js`
  - [x] Registered routes in `src/app.js` and initialized worker in `src/server.js`
  - [x] Created `tests/aiChat.test.js` with 8 automated test cases — **all passing**
  - [x] Ran complete test suite — **123/123 tests passing across all 10 test suites**
  - [x] Performed live curl end-to-end verification of weekly report generation, retrieval, AI chat query, and prompt chips
  - [x] Created documentation artifact `api-docs-be401-be402.md`

> **Sprint 4 Complete:** All Sprint 4 backend tickets (BE-401, BE-402) are fully implemented and verified!

## Sprint 5: Recovery Intelligence & Organic Sharing
### BE-501: Daily Recovery & Readiness API
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Build `POST /api/v1/recovery` to log daily sleep duration (hours), soreness (1–5), energy level (1–5), and body weight (kg/lbs). Upserts on `(user_id, log_date)`.
  - Build `GET /api/v1/recovery` to fetch user recovery history with date range filtering.
  - Build `GET /api/v1/recovery/today` for current/latest recovery check-in.
  - Build `GET /api/v1/recovery/readiness` to compute an algorithmic 0–100 Daily Readiness Score based on sleep, soreness, and energy with readiness tier (`Optimal`, `Moderate`, `Fatigued`, `Needs Rest`).
- **Completed Tasks:**
  - [x] Implemented `RecoveryModel` in `src/models/recovery.model.js` (upsert, date filtering, latest check-in, 0-100 readiness score breakdown)
  - [x] Implemented `src/validators/recovery.validator.js`
  - [x] Implemented `src/controllers/recovery.controller.js`
  - [x] Created `src/routes/recovery.routes.js` and mounted at `/api/v1/recovery`
  - [x] Created `tests/recovery.test.js` with 11 automated test cases — **all passing**

### BE-502: Subjective-Objective Correlation Engine
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Cross-reference declining or high-RPE workout sessions against the preceding 48 hours of sleep/soreness logs.
  - Build `src/services/correlationEngine.js` calculating:
    - Sleep debt correlation: session performance (tonnage & RPE) when sleep < 6.5h vs sleep >= 7h.
    - Soreness impact: effect of high soreness (>= 4) on session RPE drift and volume drops.
    - Correlation coefficients / heuristic flags: `SLEEP_DEBT_FATIGUE_SPIKE`, `HIGH_SORENESS_VOLUME_SUPPRESSION`.
  - Build `GET /api/v1/recovery/correlations` returning structured correlation insights.
  - Integrate correlation insights into `AICoachService` weekly report and `AIChatService` fitness queries.
- **Completed Tasks:**
  - [x] Implemented `CorrelationEngine` in `src/services/correlationEngine.js`
  - [x] Connected recovery correlations to `AICoachService.synthesizeWeeklyReportMarkdown` and `WeeklyReportModel.generateForUser`
  - [x] Integrated `GET /api/v1/recovery/correlations` in `recovery.controller.js` and `recovery.routes.js`
  - [x] Created `tests/correlation.test.js` with 3 automated test cases — **all passing**

### BE-503: Shareable Milestone Payload Generator
- **Status:** ✅ COMPLETED
- **Requirements (from BRD):**
  - Endpoint generating summary metadata for 30-day transformations, PR badges, and consistency streaks.
  - Deliver:
    - `GET /api/v1/milestones`: Comprehensive milestone package (recent PRs, 30-day volume growth %, active streak, total workouts, top lift progress).
    - `GET /api/v1/milestones/pr/:exerciseId`: Single PR celebration payload formatted for social card export (exercise name, new 1RM, previous 1RM, improvement %).
    - `GET /api/v1/milestones/streak`: Consecutive active training weeks/days and consistency badges.
- **Completed Tasks:**
  - [x] Implemented `MilestoneModel` in `src/models/milestone.model.js` (streaks, all-time PR milestones, 30d transformation volume, achievement badges)
  - [x] Implemented `src/validators/milestone.validator.js`
  - [x] Implemented `src/controllers/milestone.controller.js`
  - [x] Created `src/routes/milestone.routes.js` and mounted at `/api/v1/milestones`
  - [x] Created `tests/milestone.test.js` with 7 automated test cases — **all passing**
  - [x] Ran full project test suite — **146/146 tests passing across all 13 test suites**
  - [x] Performed live curl end-to-end testing across all 10 verification steps
  - [x] Created documentation artifact `api-docs-be501-be502-be503.md`

> **Sprint 5 Complete:** All Sprint 5 backend tickets (BE-501, BE-502, BE-503) are fully implemented and verified!
> **All BRD Core Sprints (Sprint 1 through Sprint 5) are 100% COMPLETE!**

---

## Sprint 6: Production Hardening, OAuth & Real-Time Sync (Architecture Section 2.1)

### BE-601: OAuth2 Social Auth (Google/Apple) & Account Security API
- **Status:** ✅ COMPLETED
- **Requirements (from BRD Section 2.1 & BE-101):**
  - Implement full OAuth2 sign-in endpoints for Google and Apple tokens (`POST /api/v1/auth/oauth/google`, `POST /api/v1/auth/oauth/apple`).
  - Support automatic user account creation or linking with email uniqueness.
  - Issue standard JWT access (15m) and rotating refresh token (7d).
  - Implement `POST /api/v1/auth/change-password` with current password verification and token invalidation.
  - Implement `DELETE /api/v1/auth/account` for GDPR-compliant account deletion with cascading database cleanup.
- **Completed Tasks:**
  - [x] Added `auth_provider` and `auth_provider_id` columns to `users` table and schema
  - [x] Implemented `findOrCreateByOAuth`, `updatePassword`, and `deleteAccount` in `src/models/user.model.js`
  - [x] Created `src/services/oauthService.js` for Google and Apple token validation
  - [x] Added validators in `src/validators/auth.validator.js` and controllers in `src/controllers/auth.controller.js`
  - [x] Created `tests/oauth.test.js` with 8 automated test cases — **all passing**

### BE-602: Real-time Live Workout Sync via WebSockets & Rest Timer Engine
- **Status:** ✅ COMPLETED
- **Requirements (from BRD Section 2.1):**
  - Implement WebSocket architecture using `socket.io` with JWT authentication handshake.
  - Support real-time workout rooms (`workout:<sessionId>` or `user:<userId>`).
  - Broadcast real-time set events (`set:logged`) with calculated Epley 1RM.
  - Synchronized rest timer management (`rest_timer:start`, `rest_timer:cancel`).
  - Real-time safety alert broadcast (`safety:alert`) when joint pain is flagged during an active session.
- **Completed Tasks:**
  - [x] Installed `socket.io` and `socket.io-client`
  - [x] Created `src/sockets/workoutSocket.js` with authenticated JWT connection handler and room management
  - [x] Wired WebSocket server into `src/server.js` using `http.createServer(app)`
  - [x] Created `tests/workoutSocket.test.js` with 6 automated test cases — **all passing**
  - [x] Ran full project test suite — **160/160 tests passing across all 15 test suites**
  - [x] Performed live end-to-end verification of Google OAuth, Apple OAuth, password change, account deletion, and live WebSocket set broadcast
  - [x] Created documentation artifact `api-docs-be601-be602.md`

> **Sprint 6 Complete:** All Sprint 6 backend tickets (BE-601, BE-602) are fully implemented and verified!

---

## Repository & Deployment

### Git & GitHub Repository Setup
- **Status:** ✅ COMPLETED
- **Remote Repository:** `https://github.com/AishikDalui/MakeMeFitterBE.git`
- **Branch:** `main`
- **Summary:**
  - Initialized Git repository with `main` branch.
  - Crafted comprehensive, production-ready `README.md` covering architecture, setup, all 16 endpoints, WebSocket protocol, and test guides.
  - Configured clean `.gitignore` and `.env.example`.
  - Pushed all 81 project files (17,574 insertions) to `origin/main`.

### Security Audit & Hardening (All 17 Findings Resolved)
- **Status:** ✅ COMPLETED
- **Critical Fixes:**
  - **C1 (OAuth Verification):** Replaced insecure `jwt.decode()` + JSON fallback in `oauthService.js` with cryptographic verification (`google-auth-library` for Google, Apple JWKS + Node native `crypto.createPublicKey` for Apple).
  - **C2 (JWT Secrets):** Added startup `validateSecret()` in `src/config/index.js` (fail-fast in production on weak/missing secrets) and generated 512-bit random secrets in `.env`.
- **High Fixes:**
  - **H1 (Account Deletion):** Added `confirmPhrase: "DELETE MY ACCOUNT"` + `confirmPassword` verification on `DELETE /api/v1/auth/account`.
  - **H2 (CORS):** Restricted Express and Socket.io CORS to whitelisted `CORS_ORIGINS` in production.
  - **H3 (Auth Rate Limiting):** Added dedicated per-endpoint rate limiters for login, signup, refresh/OAuth, password change, and account deletion.
  - **H4 (WebSocket Room Auth):** Verified `workout_sessions.user_id` ownership in PostgreSQL before allowing `workout:join`.
  - **H5 (Password Max Length):** Capped password inputs at 128 characters to prevent bcrypt CPU DoS.
- **Medium & Low Fixes:**
  - **M1:** Added 5-attempt login lockout (`checkLoginLockout`, `recordFailedLogin`, `clearFailedLogins`).
  - **M2:** Scheduled daily BullMQ token cleanup cron (`scheduleTokenCleanupCron`).
  - **M3:** Added refresh token reuse detection (`detectReuse`) revoking all user tokens on theft.
  - **M4/M6:** Added max length/bounds on workout `notes`, `sets` array (max 100), `weightKg`, `reps`, and reduced Express JSON limit to `1mb`.
  - **M5:** Sanitized production error responses in `error.middleware.js`.
  - **L1–L4:** Configured Helmet HSTS/CSP, explicit DB pool limits, Redis password auth support, and `X-Request-ID` audit middleware.
- **Verification:** **164/164 tests passing across all 15 test suites**.

### Dockerization (Industry-Standard Container Setup)
- **Status:** ✅ COMPLETED
- **Files Created/Updated:**
  - `Dockerfile` — Multi-stage (`base`, `deps`, `development`, `production`) on `node:22-alpine` with `dumb-init`, non-root `nodejs` user (UID 1001), `npm ci --omit=dev`, and native Node `HEALTHCHECK`.
  - `.dockerignore` — Excludes `node_modules`, `.env*`, tests, docs, and git metadata from build context.
  - `docker-compose.yml` — Orchestrates `postgres:16-alpine` (auto-running `db/schema.sql` & `db/seed_exercises.sql`), `redis:7-alpine` (password-protected + AOF persistence), and `api` (`read_only: true`, `no-new-privileges:true`, resource limits, log rotation, healthcheck dependencies).
  - `docker-compose.dev.yml` — Development override with `nodemon` hot-reload and local DB/Redis port bindings.
  - `.env.docker.example` & `.gitignore` — Template for Docker environment variables with `.env.*` gitignored.
  - `src/server.js` — Added `SIGTERM`/`SIGINT` graceful shutdown for HTTP, Socket.io, BullMQ, Redis, and PostgreSQL pool.
- **Verification:** `docker compose config --quiet` valid for both production and dev configs; `npm test` **164/164 tests passing**.

---

## Notes / Decisions
- Backend only — no frontend work
- After each ticket: full E2E testing, then wait for user instruction
