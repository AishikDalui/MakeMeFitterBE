# MakeMeFitter Backend (MakeMeFitterBE)

> **AI-Powered Personal Fitness Intelligence System**  
> Built with a strict **"Deterministic First, AI Second"** architectural principle. All mathematical calculations, one-rep maxes, volume loads, fatigue indexing, and plateau detections are calculated deterministically via validated sports science algorithms before being synthesized by AI.

---

## 🌟 Highlights & Features

- **🛡️ Deterministic First, AI Second**: Numbers and safety rules are strictly computed by deterministic code (Brzycki formula, tonnage metrics, volume delta), while LLMs (Gemini / OpenAI) act as narrative and insight layers.
- **🔐 Secure Multi-Factor Authentication**: Access & Refresh token rotation, bcrypt password hashing, and OAuth2 social login (Google & Apple ID token verification).
- **🏋️ 313+ Curated Exercises**: Normalized database categorized by muscle groups, movement patterns, equipment, and mechanics.
- **📋 Routine & Active Session Builder**: Multi-exercise routines with target sets, reps, weight, RPE, rest timers, and order sequencing.
- **⚠️ Real-Time Safety & Pain Flagging**: Immediate joint/muscle pain classification (`mild`, `moderate`, `severe`), logging pain notes, and returning instant form checks or exercise swap alternatives.
- **📈 Advanced Analytics Engine**:
  - Deterministic 1RM calculation (Brzycki formula)
  - Volume load per muscle group & overall session tonnage
  - Weekly consistency scoring
  - Progressive overload & plateau detection rule engine
  - Historical analytics chart aggregations (`volume`, `one_rm`, `frequency`, `bodyweight`)
- **🤖 BullMQ Weekly AI Report Pipeline**: Asynchronous background jobs generating weekly executive fitness summaries with AI narrative coaching, highlights, and tailored action plans.
- **💬 "Ask Your Fitness Data" (RAG AI Chat)**: Natural language query engine with context retrieval across user logs, PRs, consistency, recovery, and workout history.
- **🧘 Readiness & Recovery Scoring**: Daily subjective check-ins (sleep quality, muscle soreness, stress levels, energy, resting HR) mapped to a composite 0–100 Readiness Score and workout intensity recommendations.
- **🔍 Subjective-Objective Correlation Engine**: Pearson correlation between recovery factors (sleep/stress) and workout performance metrics (volume, 1RM).
- **🏆 Viral Shareable Milestones**: High-engagement shareable milestone generator (PRs, streaks, volume milestones) with aesthetic badges and customizable metric cards.
- **⚡ Real-Time WebSocket Synchronization**: Socket.io live workout collaboration and cross-device active session sync with optimistic updates and room-based broadcasting.

---

## 🏗️ Architecture & Philosophy

```
                                  +---------------------------------------+
                                  |         Client (Mobile / Web)         |
                                  +---------------------------------------+
                                        | HTTP REST             | WebSocket
                                        v                       v
                      +-------------------------------------------------------+
                      |                 Express 4.x REST & Socket.io          |
                      |   - JWT Auth & OAuth2 Middleware                      |
                      |   - Helmet, CORS & Rate Limiting                      |
                      |   - Input Validation (express-validator)              |
                      +-------------------------------------------------------+
                                  |                                   |
                +-----------------+-----------------+                 |
                v                                   v                 v
   +----------------------------+     +----------------------------+  +-------------------+
   |   Deterministic Engines    |     |      BullMQ & Redis        |  |  Socket.io Rooms  |
   | - Brzycki 1RM Calculation  |     | - Weekly Report Cron       |  | - Active Workouts |
   | - Volume Load & Tonnage    |     | - Asynchronous Job Workers |  | - Live Set Sync   |
   | - Overload / Plateau Rules |     +----------------------------+  +-------------------+
   | - Readiness Scoring (0-100)|                   |
   | - Pearson Correlation      |                   |
   +----------------------------+                   |
                |                                   v
                |                     +----------------------------+
                |                     |    AI Synthesis (LLM)      |
                |                     | - Gemini / OpenAI Engine   |
                |                     | - Weekly Narrative Reports |
                |                     | - Context-Aware Fitness RAG|
                |                     +----------------------------+
                v                                   |
   +------------------------------------------------+
   |             PostgreSQL Database                |
   | - Users, Profiles & Goals                      |
   | - 313+ Normalized Exercises                    |
   | - Routines & Routine Exercises                 |
   | - Workout Sessions & Exercise Sets (with Pain) |
   | - Daily Recovery Logs                          |
   | - Weekly Reports & Audit History               |
   +------------------------------------------------+
```

---

## 🛠️ Tech Stack

- **Runtime**: Node.js (>= 18.x)
- **Framework**: Express.js 4.x
- **Database**: PostgreSQL 14+ with Connection Pooling (`pg`)
- **Caching & Job Queue**: Redis + BullMQ
- **Real-Time WebSockets**: Socket.io (with JWT authentication)
- **Authentication**: JWT (Access + Refresh tokens with rotation) & OAuth2 (Google/Apple)
- **Security**: Helmet, CORS, bcryptjs, express-rate-limit
- **Validation**: express-validator
- **Testing**: Jest & Supertest (160 tests passing, 100% coverage across endpoints)

---

## 📂 Project Structure

```
MakeMeFitterBE/
├── db/
│   ├── schema.sql              # Complete PostgreSQL database schema
│   └── seed_exercises.sql      # 313 normalized exercises seed
├── src/
│   ├── app.js                  # Express app setup and route mounting
│   ├── server.js               # HTTP + Socket.io server bootstrap
│   ├── config/                 # Environment and DB/Redis configuration
│   ├── controllers/            # Route controllers for all domains
│   │   ├── auth.controller.js
│   │   ├── profile.controller.js
│   │   ├── exercise.controller.js
│   │   ├── routine.controller.js
│   │   ├── workout.controller.js
│   │   ├── analytics.controller.js
│   │   ├── report.controller.js
│   │   ├── aiChat.controller.js
│   │   ├── recovery.controller.js
│   │   └── milestone.controller.js
│   ├── middleware/             # Auth, validation, error handler, rate limiter
│   ├── models/                 # Data access layer for PostgreSQL
│   ├── queues/                 # BullMQ queue definitions and workers
│   ├── routes/                 # Express API router definitions
│   ├── services/               # Deterministic engines & AI services
│   │   ├── deterministicEngine.js   # 1RM, volume, tonnage, consistency
│   │   ├── overloadEngine.js        # Progressive overload & plateau rules
│   │   ├── aiCoachService.js        # Weekly report narrative generation
│   │   ├── aiChatService.js         # Contextual fitness RAG chatbot
│   │   ├── correlationEngine.js     # Pearson correlation analysis
│   │   └── oauthService.js          # Google & Apple token verification
│   ├── sockets/                # WebSocket handlers (workoutSocket.js)
│   └── validators/             # Request schema validation rules
├── tests/                      # 15 automated test suites (160 tests)
├── .env.example
├── .gitignore
├── jest.config.js
├── package.json
└── README.md
```

---

## 🚀 Getting Started

### 1. Prerequisites
- **Node.js**: v18.0.0 or higher
- **PostgreSQL**: v14.0 or higher running locally or remotely
- **Redis**: v6.0 or higher running locally or remotely

### 2. Clone & Install Dependencies
```bash
git clone https://github.com/AishikDalui/MakeMeFitterBE.git
cd MakeMeFitterBE
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```
Ensure your `.env` contains:
```env
PORT=3000
NODE_ENV=development
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/makemefitter
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_URL=redis://localhost:6379
JWT_SECRET=your-super-secret-jwt-key
JWT_EXPIRES_IN=15m
JWT_REFRESH_SECRET=your-super-secret-refresh-key
JWT_REFRESH_EXPIRES_IN=7d
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=100
OPENAI_API_KEY=optional_key
GEMINI_API_KEY=optional_key
AI_MODEL=gpt-4o-mini
```

### 4. Database Setup & Seeding
Create the database, apply the schema, and seed exercises:
```bash
# Create PostgreSQL database
createdb makemefitter

# Apply Schema
psql -d makemefitter -f db/schema.sql

# Seed 313 Exercises
psql -d makemefitter -f db/seed_exercises.sql
```

### 5. Run the Server
```bash
# Development mode with hot-reload
npm run dev

# Production start
npm start
```

---

## 🐳 Docker Setup (Production & Development)

The project includes a multi-stage `Dockerfile` (non-root Alpine user, `dumb-init`, built-in healthcheck, graceful shutdown) and `docker-compose.yml` orchestrating the API, PostgreSQL 16 (auto-initialized & seeded with 313 exercises), and Redis 7.

### Production Stack
```bash
# 1. Create Docker env file and generate strong JWT secrets
cp .env.docker.example .env.docker
# Fill in JWT_SECRET, JWT_REFRESH_SECRET, POSTGRES_PASSWORD, and REDIS_PASSWORD

# 2. Build and start all services
docker compose --env-file .env.docker up -d --build

# 3. Check container health
docker compose ps
curl http://localhost:3000/health
```

### Development Stack (Hot-Reload)
```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml --env-file .env.docker up --build
```

---

## 🧪 Testing

The test suite contains **160 tests across 15 test suites** validating every endpoint, calculation engine, edge case, and WebSocket event.

```bash
# Run all automated tests
npm test

# Run tests with coverage
npx jest --coverage
```

---

## 📡 API Reference Summary

### 1. Authentication & Security (`/api/v1/auth`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | No | Register new user with email & password |
| `POST` | `/api/v1/auth/login` | No | Log in and receive access + refresh tokens |
| `POST` | `/api/v1/auth/refresh` | No | Rotate refresh token and get new access token |
| `POST` | `/api/v1/auth/logout` | No | Revoke refresh token |
| `POST` | `/api/v1/auth/oauth` | No | Google / Apple ID token authentication |

### 2. User Profile & Fitness Goals (`/api/v1/profile`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/profile` | Bearer | Get current user's profile and fitness goals |
| `PUT` | `/api/v1/profile` | Bearer | Update profile info, fitness goals, and preferences |

### 3. Exercises Database (`/api/v1/exercises`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/exercises` | Bearer | Search and filter 313+ exercises by muscle, pattern, equipment |
| `GET` | `/api/v1/exercises/:id` | Bearer | Get detailed exercise info, mechanics, and alternatives |

### 4. Routines (`/api/v1/routines`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/v1/routines` | Bearer | Create routine with ordered exercise list |
| `GET` | `/api/v1/routines` | Bearer | List all custom routines for the user |
| `GET` | `/api/v1/routines/:id` | Bearer | Get routine details with nested exercises |
| `PUT` | `/api/v1/routines/:id` | Bearer | Update routine details and exercises |
| `DELETE` | `/api/v1/routines/:id` | Bearer | Delete a routine |

### 5. Workout Logger & Safety (`/api/v1/workouts`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/v1/workouts` | Bearer | Start active workout session |
| `GET` | `/api/v1/workouts/active` | Bearer | Get currently active session if one exists |
| `GET` | `/api/v1/workouts/:id` | Bearer | Get session summary with logged sets |
| `POST` | `/api/v1/workouts/:id/sets` | Bearer | Log completed set (with optional pain/safety flags) |
| `PUT` | `/api/v1/workouts/:id/complete` | Bearer | Complete session & compute deterministic summary |
| `DELETE` | `/api/v1/workouts/:id` | Bearer | Cancel / discard session |

### 6. Analytics & Rule Engine (`/api/v1/analytics`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/analytics/overview` | Bearer | High-level metrics: total volume, workouts, streak |
| `GET` | `/api/v1/analytics/charts` | Bearer | Chart time series (`volume`, `one_rm`, `frequency`, `bodyweight`) |
| `GET` | `/api/v1/analytics/overload-status` | Bearer | Progressive overload & plateau detection report |

### 7. AI Coach & RAG Chat (`/api/v1/ai`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/v1/ai/reports/generate` | Bearer | Trigger BullMQ weekly AI report job |
| `GET` | `/api/v1/ai/reports/latest` | Bearer | Get user's most recent weekly AI performance report |
| `GET` | `/api/v1/ai/reports` | Bearer | List past weekly AI reports |
| `POST` | `/api/v1/ai/chat` | Bearer | Context-aware fitness RAG Q&A |

### 8. Recovery & Readiness (`/api/v1/recovery`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/v1/recovery` | Bearer | Submit daily recovery check-in (calculates Readiness Score) |
| `GET` | `/api/v1/recovery/today` | Bearer | Get today's recovery check-in and readiness state |
| `GET` | `/api/v1/recovery/history` | Bearer | Historical recovery log list |
| `GET` | `/api/v1/recovery/correlations` | Bearer | Subjective-to-objective Pearson correlation insights |

### 9. Milestones & Social Sharing (`/api/v1/milestones`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/milestones/available` | Bearer | Detect newly achieved milestones (PRs, streaks, volume) |
| `GET` | `/api/v1/milestones/share-card` | Bearer | Generate branded shareable payload for social feeds |

---

## ⚡ WebSocket Live Workout Protocol

Connect to `ws://localhost:3000` with JWT auth token in the connection handshake query or headers:

```javascript
const socket = io('http://localhost:3000', {
  auth: { token: 'YOUR_JWT_ACCESS_TOKEN' }
});
```

### Supported Events:
| Event Name | Direction | Payload | Description |
|---|---|---|---|
| `workout:join` | Client -> Server | `{ sessionId }` | Join room for active workout session |
| `set:logged` | Client -> Server | `{ sessionId, exerciseId, setNumber, weight, reps, rpe }` | Broadcast logged set to all session devices |
| `set:synced` | Server -> Client | `{ set, estimated1RM, sessionTonnage }` | Confirms set logged with real-time 1RM |
| `exercise:pain_flagged` | Client -> Server | `{ sessionId, exerciseId, severity, notes }` | Broadcasts real-time pain/safety alert |
| `session:completed` | Server -> Client | `{ sessionId, summary }` | Emitted when session is finalized |

---

## 📜 License

MIT License. Built with ❤️ for athletes and fitness enthusiasts who value accurate, scientific progress.
