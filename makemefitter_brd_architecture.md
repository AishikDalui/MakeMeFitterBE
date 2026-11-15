# Business Requirements Document (BRD) — MakeMeFitter

**Document Version:** 1.0  
**Author:** Senior Engineering & Product Manager  
**Project Name:** MakeMeFitter — Personal Fitness Intelligence System  
**Target Stack:** React Native / Next.js (Frontend), Node.js / Express (Backend), PostgreSQL (Database), LLM API + Deterministic Engine (AI Pipeline)  

---

## 1. Executive Summary & Business Objectives

### 1.1 Vision
MakeMeFitter is not a traditional workout logger; it is an **AI-powered personal fitness intelligence system**. The primary objective is to capture structured strength training and subjective recovery data, process it through a deterministic rule engine, and use Large Language Models (LLMs) to translate complex performance trends into actionable weekly coaching insights.

### 1.2 Target Audience
* **Primary Persona:** Intermediate gym-goers (6–36 months of consistent training experience) who understand progressive overload, RPE/RIR, and frequently encounter strength plateaus.

### 1.3 Key Success Metrics (KPIs)
* **W1 Retention:** > 60% of users logging at least 3 workouts in Week 1.
* **Weekly Report Engagement:** > 75% open rate on Sunday AI Coaching Reports.
* **Query Adoption:** Average of 2+ "Ask Your Fitness Data" queries per active user per week.

---

## 2. System & Technical Architecture

### 2.1 High-Level System Architecture

```
+-----------------------------------------------------------------------+
|                           CLIENT TIER (UI)                            |
|      Mobile/Web App (React Native / Next.js / Tailwind / Stitch)      |
+-----------------------------------+-----------------------------------+
                                    | HTTPS / REST & WebSockets
                                    v
+-----------------------------------------------------------------------+
|                         API GATEWAY & AUTH                            |
|               Node.js (Express/NestJS) + JWT / OAuth2                 |
+-----------------+-----------------+-----------------+-----------------+
                  |                 |                 |
                  v                 v                 v
        +-----------------+ +---------------+ +---------------+
        | Workout Service | |  Analytics &  | |  AI Coaching  |
        | (CRUD, Routines,| | Deterministic | |   Service     |
        |   Sets, Logs)   | |  Rule Engine  | | (RAG + Prompt |
        +--------+--------+ +-------+-------+ | Orchestrator) |
                 |                  |         +-------+-------+
                 |                  |                 |
                 +------------------+-----------------+
                                    |
                                    v
+-----------------------------------------------------------------------+
|                         DATA & STORAGE TIER                           |
|  +-----------------------------+   +-------------------------------+  |
|  |   PostgreSQL (Primary DB)   |   |  Redis (Cache & Job Queues)   |  |
|  | - Raw Workout Logs          |   | - BullMQ Weekly Report Cron   |  |
|  | - Normalized Exercises      |   | - Session & Rate Limiting     |  |
|  | - AI Insights & Reports     |   +-------------------------------+  |
|  +-----------------------------+                                      |
+-----------------------------------------------------------------------+
```

### 2.2 Core Architectural Principle: Deterministic First, AI Second
LLMs must **never** calculate math or training progression directly. 
1. **Deterministic Engine:** Calculates Volume Load ($\text{Weight} \times \text{Reps} \times \text{Sets}$), Estimated 1RM (Epley Formula: $1\text{RM} = \text{Weight} \times (1 + \frac{\text{Reps}}{30})$), RPE drift, and fatigue thresholds.
2. **Safety Guardrail Layer:** Filters out dangerous recommendations (e.g., if `pain_flag == true` or $\text{RPE} \ge 9.5$ with declining reps, block weight increases).
3. **LLM Explanation Layer:** Receives structured JSON output from the Deterministic Engine and formats it into empathetic, clear natural language for the user.

### 2.3 Database Schema Overview (PostgreSQL)

* **`users`**: `id (UUID)`, `email`, `password_hash`, `experience_level`, `unit_pref (kg/lbs)`, `created_at`
* **`exercises`**: `id`, `name`, `equipment_type`, `primary_muscle_group`, `secondary_muscle_groups[]`, `is_unilateral`
* **`workout_sessions`**: `id`, `user_id`, `routine_id`, `started_at`, `completed_at`, `overall_mood (1-5)`, `session_rpe (1-10)`, `notes`
* **`exercise_sets`**: `id`, `session_id`, `exercise_id`, `set_order`, `weight_kg`, `reps`, `rpe`, `rir`, `is_warmup`, `is_failure`, `pain_reported (boolean)`
* **`recovery_logs`**: `id`, `user_id`, `log_date`, `sleep_hours`, `soreness_score (1-5)`, `energy_level (1-5)`, `body_weight_kg`
* **`weekly_reports`**: `id`, `user_id`, `week_start_date`, `deterministic_metrics_json`, `ai_summary_markdown`, `recommendations_json`, `created_at`

---

## 3. Agile Delivery Plan (5 Sprints — 2 Weeks/Sprint)

---

### SPRINT 1: Foundation, Onboarding & Normalized Exercise Library
**Sprint Goal:** Establish user authentication, user fitness profiles, and a standardized, searchable database of exercises mapped to muscle groups.

#### Backend Stories (BE)
* **BE-101: Authentication & JWT Service**
  * *Description:* Implement signup, login, refresh token rotation, and OAuth (Google/Apple) in Node.js.
  * *Acceptance Criteria:* Passwords hashed via bcrypt; JWT expires in 15m with 7d refresh token stored in PostgreSQL/Redis.
* **BE-102: User Profile & Fitness Goal API**
  * *Description:* Create `POST/GET/PATCH /api/v1/profile` to store training age, preferred units (`kg`/`lbs`), and primary goals.
* **BE-103: Normalized Exercise Database & Search API**
  * *Description:* Seed PostgreSQL with 300+ standardized exercises (`Barbell Bench Press`, `Dumbbell Incline Press`, etc.) with muscle mappings. Build `GET /api/v1/exercises?search=&muscle=&equipment=`.

#### Frontend Stories (FE)
* **FE-101: Auth & Onboarding Wizard**
  * *Description:* Build Login/Signup screens and a 4-step Onboarding flow capturing experience level, goals, and unit preference.
* **FE-102: Exercise Directory & Filter Modal**
  * *Description:* Build a searchable, categorized exercise browser with muscle-group tags and equipment filters.

---

### SPRINT 2: Smart Workout Logger & Routine Engine
**Sprint Goal:** Enable users to build custom routines and log live workouts including sets, reps, weight, RPE/RIR, and pain/safety flags.

#### Backend Stories (BE)
* **BE-201: Custom Routine CRUD API**
  * *Description:* Build endpoints to create, update, and fetch reusable workout templates (`routines` and `routine_exercises`).
* **BE-202: Active Workout Session & Set Logging API**
  * *Description:* Build `POST /api/v1/workouts` to commit completed workouts in a single transaction, alongside `GET /api/v1/exercises/:id/history` to pre-fill previous session weights/reps.
* **BE-203: Safety & Pain Flagging Logic**
  * *Description:* Support boolean `pain_reported` and `rpe`/`rir` fields at the set level to feed downstream safety checks.

#### Frontend Stories (FE)
* **FE-201: Routine Builder Screen**
  * *Description:* Interface to create routines (e.g., "Push Day A"), reorder exercises via drag-and-drop, and set target sets/reps.
* **FE-202: Live Workout Logger Sheet**
  * *Description:* Real-time workout logging screen showing ghost values from the last session, inline RPE/RIR selector wheel, rest timer, and a quick "Joint Pain / Discomfort" toggle per exercise.
* **FE-203: Post-Workout Summary & Subjective Check-in**
  * *Description:* Checkout modal capturing overall workout difficulty (1–10) and mood (1–5) upon finishing a session.

---

### SPRINT 3: Deterministic Analytics & Progressive Overload Engine
**Sprint Goal:** Turn raw workout logs into structured performance graphs, 1RM trends, muscle volume distributions, and rule-based overload targets.

#### Backend Stories (BE)
* **BE-301: Deterministic Metrics Calculation Service**
  * *Description:* Compute Epley 1RM, total tonnage per muscle group, and week-over-week volume deltas upon workout completion.
* **BE-302: Progressive Overload & Plateau Detection Rule Engine**
  * *Description:* Implement algorithmic rules:
    * *Rule A (Increase):* Target reps hit across all sets at $\text{RPE} \le 8 \rightarrow$ Recommend $+2.5\text{ kg}$.
    * *Rule B (Maintain/Plateau):* Weight static or reps declining over 2 sessions with $\text{RPE} \ge 8.5 \rightarrow$ Flag plateau and recommend maintaining load.
    * *Rule C (Safety Block):* If `pain_reported == true` $\rightarrow$ Suppress overload and suggest regression/substitute.
* **BE-303: Analytics Charts API**
  * *Description:* Build `GET /api/v1/analytics/overview` returning time-series data for strength progression and muscle distribution.

#### Frontend Stories (FE)
* **FE-301: Performance Analytics Dashboard**
  * *Description:* Interactive line charts for Estimated 1RM and Volume Load (7d, 30d, 90d toggles) and a radar/bar chart for weekly muscle-group sets.
* **FE-302: Smart Target Badges Inside Logger**
  * *Description:* Display a pill badge inside the live logger (e.g., `"Coach Target: 45kg x 8 reps (Maintain Load - High Fatigue last session)"`).

---

### SPRINT 4: Weekly AI Coach Report & "Ask Your Fitness Data"
**Sprint Goal:** Deliver the core product differentiator—automated Sunday intelligence reports and a natural language chat interface grounded in user workout history.

#### Backend Stories (BE)
* **BE-401: Weekly AI Report Cron Pipeline (BullMQ)**
  * *Description:* Scheduled Sunday job that aggregates 4 weeks of deterministic metrics, builds a structured JSON context, and calls the LLM with strict guardrails (distinguish observations from hypotheses; no medical diagnoses).
* **BE-402: "Ask Your Fitness Data" RAG/SQL-Tool Pipeline**
  * *Description:* Build `POST /api/v1/ai/chat` allowing users to ask questions. The backend fetches the user's last 30–90 days of structured workout summaries and injects them into the system prompt.

#### Frontend Stories (FE)
* **FE-401: Weekly AI Fitness Report View**
  * *Description:* Dedicated Sunday report card screen featuring executive highlights (`+4% Strength`, `Bench Plateau Detected`), expandable "Why this happened" cards, and a 4-point Action Plan for next week.
* **FE-402: "Ask Your Fitness Data" Chat Drawer**
  * *Description:* Conversational interface with pre-built prompt chips (*"Why has my bench stalled?"*, *"Which muscle group am I neglecting?"*) and inline mini-charts inside AI responses.

---

### SPRINT 5: Recovery Intelligence & Organic Sharing
**Sprint Goal:** Connect subjective readiness (sleep, soreness, mood) with objective gym performance, and allow users to export sleek milestone cards.

#### Backend Stories (BE)
* **BE-501: Daily Recovery & Readiness API**
  * *Description:* Build `POST/GET /api/v1/recovery` to log sleep duration, soreness (1–5), energy, and body weight.
* **BE-502: Subjective-Objective Correlation Engine**
  * *Description:* Cross-reference declining workout sessions against the preceding 48 hours of sleep/soreness logs and append correlation flags to the AI context.
* **BE-503: Shareable Milestone Payload Generator**
  * *Description:* Endpoint generating summary metadata for 30-day transformations, PR badges, and consistency streaks.

#### Frontend Stories (FE)
* **FE-501: Daily Readiness Check-in Widget & Recovery Map**
  * *Description:* 15-second morning or pre-workout slider card on the Home screen for Sleep, Energy, and Soreness, plus a visual muscle recovery heatmap.
* **FE-502: Shareable Milestone Card Studio**
  * *Description:* Exportable social card generator (Instagram Story / 1:1 ratio) displaying PRs, 30-day strength growth, or Weekly Coach Report highlights.