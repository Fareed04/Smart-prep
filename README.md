# Smart-Prep: High-Velocity AI Assessment & Study Intelligence Platform

Smart-Prep is an AI-driven assessment simulation and study intelligence platform designed to accelerate candidate preparation for high-stakes corporate aptitude tests, Big 4 graduate trainee assessments (KPMG, EY, PwC, Deloitte), banking assessments, and professional certifications.

All AI workloads run securely on the server via an Express proxy (`server.ts` + `server/gemini.ts`) powered by Google Gemini (`gemini-4-hydrogen`, with automatic fallback to `gemini-3.5-flash-lite`). The platform ingests bulk past questions from PDFs, images (OCR), Word documents, and text—deduplicating and aligning them to contemporary 2026 cognitive standards—to generate precision-timed mock simulations, adaptive assessments, interactive study guides, and structured company intelligence dossiers.

---

## Key System Functionalities

### 1. Zen Quiz Engine & Adaptive Simulations (`QuizScreen` & `ZenMode`)
- **Zero-Scroll Zen Mode**: Viewport-contained exam interface engineered so candidates stay focused on questions without vertical page scrolling.
- **Dual Dynamic Layouts**:
  - **Passage-Based Layout**: Side-by-side reading passage and question panel on desktop with scroll-isolated reference viewing on mobile.
  - **Standard Question Layout**: Clean, uncluttered question stem and option matrix for Numerical, Verbal, Logical, and Situational Judgement assessments.
- **Adaptive AI Mode with In-App Recovery**: Dynamically scales question difficulty based on real-time accuracy. If an upstream AI call fails or an API key is missing/invalid, an in-app recovery dialog lets you **Retry** or **Finish & Score Now** without losing progress.
- **Test-Taking Toolkit**:
  - **Option Elimination (`E` / `Cmd/Ctrl+E`)**: Strike through unlikely choices to narrow down answers.
  - **Question Flagging & Quick Grid**: Flag challenging items and jump across questions effortlessly.
  - **Keyboard Navigation**: Select options with `1`–`4` or `A`–`D`, navigate with `Enter` / `N` (Next) and `P` (Previous), and toggle calculator (`C`) or scratchpad notes (`N`).
  - **Mastery Mode vs. Standard Mode**: Practice in standard timed simulation or Mastery Mode (which re-queues missed questions for retention).
  - **Pacing Timer**: Live countdown with low-time visual warnings and optional hide-timer toggle.

### 2. Dashboard & Visual Streak Calendar (`Dashboard`, `StreakCalendar`, `RecentSessionsList`)
- **Streamlined Editorial Dashboard**: Asymmetric, low-clutter responsive grid balancing daily progress, XP progression, categorical mastery stats, and quick-launch controls across desktop, tablet, and mobile.
- **Interactive Streak Calendar (`StreakCalendar`)**: Monthly calendar grid driven by `userProfile.streak`, `userProfile.lastActive`, and completed sessions—highlighting active streak days, daily session counts, average accuracy, month-by-month navigation, and progress toward consistency milestones (3, 7, 14, 30, 60, and 100 days).
- **Recent Sessions Tracker**: Filterable history of past simulations showing date, company/style, accuracy percentage, elapsed time, question count, and one-click detailed review.
- **AI Study Coach**: Server-generated "Work Smarter" recommendations analyzing recent scores, accuracy trends, and pacing bottlenecks.

### 3. Company Intelligence & Organization Research (`CompanyIntel`)
- **Structured Corporate Dossiers**: Deep-dive briefings on major employers (Big 4, investment banks, consulting, FMCG, and custom organizations) organized into clean, scannable views:
  - **Executive Overview & Divisions**: Core business lines, leadership, market positioning, and recent strategic developments (2024–2026) with candidate relevance notes.
  - **Assessment Provider & Pipeline**: Test provider identification (e.g., SHL, Cappfinity, Korn Ferry, Cubiks), multi-stage hiring funnel, and stage-specific tactics.
  - **Core Values & Behavioral Playbook**: Cultural pillars paired with SJT and interview alignment guidance.
  - **Interview Arsenal**: Tailored *"Why This Company"* pitch angles and high-signal reverse interview questions to ask assessors.
- **On-Demand Fresh Question Generation & Practice Controls**:
  - **Generate New Questions (Split Button)**: Synthesize brand-new company-tailored questions directly from any dossier without repeating previous items:
    - *Standard Mock (15 Fresh Questions)*: Builds and immediately launches a timed cross-category simulation.
    - *Adaptive AI Mode*: Launches a dynamic difficulty-scaling assessment tailored to the firm.
    - *Add Fresh Questions to Pool*: Generates and saves 15 new company-specific questions into your bank.
  - **Retake Saved Questions**: Dedicated **Retake Saved ({count})** action whenever saved questions for the target company exist in your pool.
  - **Commercial Readiness Mini-Quiz**: Built-in *Test Your Knowledge* quiz with instant explanations plus post-submission options to **Retake This Quiz** or **Generate Full Assessment**.
- **Export & Resilient Fallbacks**: Export complete dossiers as formatted PDFs (`jspdf`), copy structured briefs, and rely on built-in curated fallback dossiers when offline or rate-limited.

### 4. Interactive Floating Calculator (`Calculator`)
- **Draggable Floating Widget**: Non-obstructive calculator confined cleanly within the viewport with minimize-to-chip support.
- **Standard, Unary & Memory Operations**: Arithmetic, square root, square, percentage, reciprocal, negation, plus full memory register (`MC`, `MR`, `M+`, `M-`, `MS`).
- **Streamlined Recent History Strip**: Clean recent-calculation pills and expandable history log for one-tap value recall without visual clutter.
- **Touch-Ready Responsive Design**: Smoothly adapts between desktop floating panel and compact mobile drawer with $\ge 44\text{px}$ tap targets.

### 5. Visual Linear Progress Extraction Screen (`ProcessingScreen`)
- **Animated Linear Progress Bar**: Real-time multi-file extraction tracker with hardware-accelerated shimmer sweep (`animate-progress-shimmer`).
- **4-Phase Pipeline**:
  1. *Ingestion & OCR* (15%): Multi-format PDF, DOCX, and image parsing.
  2. *Pattern Extraction* (40%): Question stem, passage separation, answer key, and explanation structuring.
  3. *Deduplication & Verification* (70%): Duplicate removal and alignment with 2026 cognitive standards.
  4. *Finalizing Pool* (95%): Categorization, difficulty tagging, and simulation readiness.

### 6. Interactive Study Hub (`StudyHub`)
- **Custom AI Study Guides**: Server-generated topic guides (*Numerical*, *Verbal*, *Logical/Inductive*, *Situational Judgement*, *General Strategy*) with optional reference PDF ingestion.
- **Embedded Knowledge Checks**: Auto-generated 5-question comprehension checks directly inside study guides.
- **Zen Reader Mode**: Distraction-free reading mode with adjustable typography sizes and warm sepia/light/dark themes.
- **3D Interactive Flashcards & Focus Calendar**: Double-sided flip cards with category/difficulty filters and integrated monthly study tracking.

### 7. Design System, Motion, Branding & PWA
- **Editorial Typography & Surfaces**: Pairs `Bricolage Grotesque` display headlines, `Plus Jakarta Sans` interface copy, and `JetBrains Mono` tabular numeric readouts over crisp architectural hairline surfaces with full Light and Dark mode support.
- **Purposeful Motion (`motion/react`)**: Spring physics, smooth layout transitions, tactile button press feedback, and automatic `prefers-reduced-motion` support (`MotionConfig reducedMotion="user"`).
- **Adaptive SVG Favicon & PWA Support**: Custom obsidian/slate Smart-Prep SVG favicon (`/public/favicon.svg`) with automatic light/dark browser tab adaptation and blue accent indicator, synced with `index.html` theme-color meta tags and the Vite PWA manifest (`vite-plugin-pwa`).

### 8. Hybrid Local + Cloud Resilience
- **Firebase Auth & Cloud Firestore**: Persistent cross-device sync for profiles, question pools, quiz sessions, and study guides.
- **Quota-Exhaustion Protection**: Automatically detects Firestore write limits and falls back to `localStorage` so active exams and study sessions continue smoothly.

---

## End-to-End System Architecture & Workflow

```text
┌────────────────────────────────────────────────────────────────────────┐
│                      1. AUTHENTICATION & ONBOARDING                    │
│        Sign in via Firebase Auth or continue with local state          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                    2. DASHBOARD & STREAK CALENDAR                      │
│   Track Daily Streak Calendar, XP, Mastery Stats & Recent Sessions     │
└───────┬───────────────────────────┼───────────────────────────┬────────┘
        │                           │                           │
        ▼                           ▼                           ▼
┌──────────────────┐    ┌────────────────────────┐    ┌──────────────────┐
│   UPLOAD FILES   │    │     COMPANY INTEL      │    │    STUDY HUB     │
│ Ingest PDFs,     │    │ Research target firm,  │    │ Generate guides, │
│ DOCX, images     │    │ export PDF dossiers,   │    │ 3D flashcards,   │
│ & past questions │    │ Generate New Questions │    │ Knowledge Checks │
└───────┬──────────┘    └───────────┬────────────┘    └──────────────────┘
        │                           │ (Standard Mock / Adaptive / Add to Pool)
        └─────────────┬─────────────┘
                      ▼
┌────────────────────────────────────────────────────────────────────────┐
│                  3. SERVER-SIDE GEMINI PROXY API                       │
│   Express endpoints (/api/gemini/*, /api/company-*, /api/study-tips)   │
│   gemini-4-hydrogen -> gemini-3.5-flash-lite fallback & fast-fail auth │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   4. ASSESSMENT SETUP & ZEN QUIZ                       │
│   Category, Difficulty, Duration, Adaptive AI, Floating Calculator     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                 5. PERFORMANCE REPORT & STREAK SYNC                    │
│   Category breakdown, First-Principles review, Streak & XP updates     │
└────────────────────────────────────────────────────────────────────────┘
```

### Server-Side API Endpoints (`server.ts`)
All Gemini requests are proxied server-side so `GEMINI_API_KEY` stays strictly on the server:
- `POST /api/gemini/extract-questions` — Bulk question extraction & passage separation from uploaded documents/images.
- `POST /api/gemini/mock-assessment` — Generates 15 fresh company-tailored questions across core cognitive categories.
- `POST /api/gemini/adaptive-question` — Generates the next difficulty-calibrated question based on prior performance.
- `POST /api/gemini/study-guide` — Synthesizes structured Markdown study guides (with optional PDF attachments).
- `POST /api/gemini/knowledge-check` — Creates 5-question comprehension quizzes from study guide content.
- `POST /api/gemini/migrate-questions` — Splits legacy reading comprehension passages into dedicated `passage` fields.
- `POST /api/study-tips` — Generates personalized AI Study Coach feedback from session history.
- `POST /api/company-research` — Builds structured company intelligence dossiers with resilient fallbacks.
- `POST /api/company-quiz` — Generates company-specific commercial readiness mini-quizzes.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend Framework** | React 19, TypeScript 5.8, Vite 6 |
| **Styling & Motion** | Tailwind CSS v4, Motion (`motion/react`), Lenis Smooth Scroll |
| **Typography & Icons** | Bricolage Grotesque, Plus Jakarta Sans, JetBrains Mono, Lucide React |
| **Charts & Effects** | Recharts, Canvas Confetti |
| **Backend & Proxy** | Node.js, Express (`server.ts`), TSX, esbuild |
| **AI Integration** | `@google/genai` (server-side proxy using `gemini-4-hydrogen` with `gemini-3.5-flash-lite` fallback) |
| **Document Processing** | `pdf-lib` (PDFs), `mammoth` (DOCX), image OCR via Gemini multimodal inputs |
| **Export & PWA** | `jspdf`, `html-to-image`, `vite-plugin-pwa` |
| **Database & Auth** | Firebase Authentication & Cloud Firestore with automatic `localStorage` fallback |

---

## Developer Setup & Running Locally

### Prerequisites
- Node.js 18+ or 20+
- A valid Google Gemini API Key ([Google AI Studio](https://aistudio.google.com/)) configured as `GEMINI_API_KEY` (or via **Settings > Secrets** in AI Studio)
- A Firebase project (Authentication & Firestore enabled)

### Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Create a `.env` file in the root directory based on `.env.example`:
   ```env
   # Gemini API Key (server-side only, never exposed to the browser)
   GEMINI_API_KEY=your_gemini_api_key
   ```
   *(Firebase client configuration is loaded from `firebase-applet-config.json` or corresponding `VITE_FIREBASE_*` variables.)*

3. **Start the development server:**
   ```bash
   npm run dev
   ```
   Runs the full-stack Express + Vite middleware server on `http://localhost:3000`.

4. **Type-check, build, and run in production:**
   ```bash
   npm run lint   # Runs tsc --noEmit
   npm run build  # Builds client bundle (dist/) and server bundle (dist/server.cjs)
   npm start      # Runs node dist/server.cjs
   ```

---

## License

This project is open-source and intended for personal learning and corporate assessment preparation.
