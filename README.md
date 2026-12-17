# MCQ AI Solver

A study helper that photographs a multiple-choice question, extracts the text with OCR, asks **four AI models in parallel** (OpenAI, Google Gemini, Anthropic Claude, DeepSeek), and compares their answers with a **weighted consensus algorithm**.

- **Mobile:** React Native + Expo SDK 58 + TypeScript + Expo Router + Zustand
- **Backend:** Node.js + Express 5 + TypeScript + Zod
- **Demo Mode:** the whole app works with simulated OCR and AI answers, so you can test everything **without buying API credits**.

> Consensus means the models agree with each other. It does **not** guarantee the answer is correct.

---

## Contents

1. [Project structure](#project-structure)
2. [Features](#features)
3. [Requirements](#requirements)
4. [Put the code in your GitHub repo](#put-the-code-in-your-github-repo)
5. [Run the backend](#run-the-backend)
6. [Run the Expo app](#run-the-expo-app)
7. [Configure the backend URL on a phone](#configure-the-backend-url-on-a-phone)
8. [Demo Mode (mock mode)](#demo-mode-mock-mode)
9. [Configure real API keys](#configure-real-api-keys)
10. [How the consensus works](#how-the-consensus-works)
11. [REST API](#rest-api)
12. [Tests, type checks and linting](#tests-type-checks-and-linting)
13. [Security notes](#security-notes)
14. [Known limitations](#known-limitations)
15. [Troubleshooting](#troubleshooting)

---

## Project structure

```
mcq-ai-solver/
├─ README.md
├─ .gitignore
├─ backend/
│  ├─ .env.example
│  ├─ package.json, tsconfig.json, eslint.config.js, vitest.config.ts
│  └─ src/
│     ├─ server.ts                 # starts HTTP server
│     ├─ app.ts                    # Express app factory (CORS, helmet, rate limit, routes)
│     ├─ config/env.ts             # Zod-validated environment variables
│     ├─ routes/api.routes.ts      # /api/* routes
│     ├─ controllers/ApiController.ts
│     ├─ middleware/               # errors, rate limiting, uploads, auth hook, request logging
│     ├─ providers/
│     │  ├─ ai/                    # AIProvider interface + OpenAI, Gemini, Claude, DeepSeek, Mock adapters
│     │  ├─ ocr/                   # OcrProvider interface + Google Vision, Mock adapters
│     │  └─ mockData.ts            # demo questions
│     ├─ services/
│     │  ├─ AnalysisService.ts     # concurrent provider calls, timeouts, repair attempt
│     │  ├─ AnswerConsensusService.ts  # weighted voting
│     │  ├─ responseNormalizer.ts  # JSON extraction + Zod validation + option normalization
│     │  ├─ ocrParser.ts           # raw OCR text -> question + options
│     │  ├─ OcrService.ts
│     │  └─ prompt.ts              # system prompt + prompt builders
│     ├─ schemas/                  # Zod request/response schemas
│     ├─ types/                    # shared TypeScript types
│     ├─ utils/                    # logger (redacts secrets), timeouts, errors
│     └─ tests/                    # Vitest + Supertest test suites
├─ ocr-service/                    # free Python OCR (RapidOCR + Flask), port 8000
└─ mobile/
   ├─ .env.example
   ├─ app.json, package.json, tsconfig.json, eslint.config.js
   ├─ app/                         # Expo Router screens
   │  ├─ _layout.tsx               # stack navigator + theme
   │  ├─ index.tsx                 # Home
   │  ├─ camera.tsx                # Camera (alignment frame, flash, permission handling)
   │  ├─ image-review.tsx          # Crop / rotate / retake / confirm, then OCR
   │  ├─ ocr-preview.tsx           # Editable question + options
   │  ├─ processing.tsx            # Live per-provider progress
   │  ├─ result.tsx                # Recommended answer, agreement, individual answers
   │  ├─ history.tsx               # Search, date filter, delete, clear all
   │  └─ settings.tsx              # Providers, weights, timeout, OCR, theme, backend status
   ├─ components/                  # Reusable UI (Card, AppButton, Badge, Skeleton, ...)
   ├─ services/                    # API client, image processing, analysis runner
   ├─ store/                       # Zustand stores (settings + history persisted in AsyncStorage)
   ├─ hooks/, constants/, types/, utils/
   └─ assets/
```

Expo Router uses `mobile/app/` for screens, so routes live there and all other code sits in sibling folders.

---

## Features

**Mobile app**
- Home: logo, **Capture Question**, **Upload from Gallery**, **Enter Question Manually**, recent history, light and dark theme.
- Camera: permission handling (including "open settings" if permanently denied), live preview, alignment frame, capture button, flash toggle (off/on/auto), retake.
- Image review: rotate left/right, crop (trim each edge with an on-image preview), retake, confirm. Images are resized to 1800 px on the longest edge and re-encoded as JPEG (quality 0.72) before upload, which keeps text readable.
- OCR preview: shows the image and the extracted question, lets you edit or add or remove options (A to J), toggle single or multiple answer, **Analyze Question**, **Retry OCR**, and shows OCR warnings.
- Processing: a card for each provider with **Waiting, Processing, Completed, Failed, Timed out** (plus "Invalid response", "Not configured" and "Disabled"). Each answer appears as soon as that provider responds.
- Results: question, all options with the **recommended answer in green** and competing answers in orange, weighted consensus %, model agreement %, valid responses, explanation, each model's answer and explanation and response time, self-reported confidence (labelled as such), a disagreement warning, **Retry analysis**, **Copy answer**, **Save result**, and a **second-pass verification** for ties or when no answer has a majority.
- History: search, filter by date (today, 7 days, 30 days), open, delete one, clear all (with confirmation). Stored on the device with AsyncStorage.
- Settings: enable or disable each provider, set voting weights (0 to 5), request timeout, OCR provider, theme, Demo Mode scenario, auto-save, and the backend connection status with latency.
- A **Demo Mode** banner appears whenever simulated OCR or AI responses are in use.
- No API keys are ever stored in or sent from the app.

**Backend**
- `GET /api/health`, `GET /api/providers`, `POST /api/ocr`, `POST /api/analyze`, `POST /api/verify`, plus `POST /api/analyze/:provider` and `POST /api/consensus`, which the app uses to show progress per provider.
- A shared `AIProvider` interface with `OpenAIProvider`, `GeminiProvider`, `ClaudeProvider`, `DeepSeekProvider` (official SDKs: `openai`, `@google/genai`, `@anthropic-ai/sdk`; DeepSeek through its OpenAI-compatible API) and `MockAIProvider`.
- Model names come only from environment variables. Nothing is hard-coded.
- `Promise.allSettled` with an independent timeout per provider (AbortSignal). One failing provider never fails the whole analysis.
- Zod validation of every request and every AI response, normalization of option letters, option text and whitespace, and **one controlled repair attempt** for malformed output.
- `AnswerConsensusService` with configurable weights and the four result categories.
- An OCR provider abstraction (Google Cloud Vision or mock) and a robust parser for `A)`, `(a)`, `A.`, `1)`, inline options and wrapped lines.
- Upload limits, MIME and magic-byte checks, temp files deleted after processing, rate limiting, helmet, configurable CORS, structured errors, logs that redact secrets and never record request bodies, and an optional bearer-token auth hook.

---

## Requirements

- **Node.js 20 or newer** (22 LTS recommended). Check with `node -v`.
- **npm** (comes with Node).
- **Git**.
- **Expo Go** on your phone (Play Store / App Store), matching **Expo SDK 58**. Alternatively use an Android emulator or iOS simulator.
- Your phone and your Windows PC on the **same Wi-Fi network**.

---

## Put the code in your GitHub repo

These steps copy the project into your local clone of `https://github.com/Dipanshugupta04/Ai-Test` and push it. Run them in **PowerShell**.

```powershell
# 1. Go to where you keep projects (change the path to suit you)
cd $HOME\Documents

# 2. Clone your repo (skip if you already have it)
git clone https://github.com/Dipanshugupta04/Ai-Test.git
cd Ai-Test

# 3. Extract the zip somewhere temporary, then copy its contents into the repo root
Expand-Archive -Path "$HOME\Downloads\mcq-ai-solver.zip" -DestinationPath "$env:TEMP\mcq-ai-solver-extract" -Force
Copy-Item -Path "$env:TEMP\mcq-ai-solver-extract\mcq-ai-solver\*" -Destination . -Recurse -Force

# 4. Check that the folders are there
Get-ChildItem -Force     # should show backend, mobile, README.md, .gitignore

# 5. Commit and push
git add .
git commit -m "Add MCQ AI Solver (Expo app + Express backend)"
git branch -M main
git push -u origin main
```

If `git push` is rejected because the GitHub repo already has commits (for example a README created on GitHub), merge them first:

```powershell
git pull origin main --allow-unrelated-histories
# resolve any conflicts (e.g. README.md), then:
git add .
git commit -m "Merge remote main"
git push -u origin main
```

`.env` files and `node_modules` are ignored by `.gitignore`, so your keys are never committed. Run `git status` before committing to double-check.

---

## Run the backend

```powershell
cd backend
npm install
Copy-Item .env.example .env     # MOCK_AI_ENABLED=true by default, so Demo Mode
npm run dev                     # starts on http://0.0.0.0:3000 with auto-reload
```

The console prints "Phone URL candidate" lines with your PC's LAN IP addresses.

Check it from a second PowerShell window:

```powershell
Invoke-RestMethod http://localhost:3000/api/health
Invoke-RestMethod http://localhost:3000/api/providers | ConvertTo-Json -Depth 5
```

Try a full analysis from PowerShell:

```powershell
$body = @{
  question = @{
    question = "Which planet in our solar system is known as the Red Planet?"
    options  = @(
      @{ label = "A"; text = "Venus" }, @{ label = "B"; text = "Mars" },
      @{ label = "C"; text = "Jupiter" }, @{ label = "D"; text = "Mercury" }
    )
    multipleAnswer = $false
  }
  mockScenario = "majority"
} | ConvertTo-Json -Depth 5
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/analyze -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 8
```

Production build:

```powershell
npm run build
npm start
```

**Windows Firewall:** the first time Node listens on the network, Windows may ask whether to allow access. Choose **Private networks**. If the phone still cannot connect, run this in an **Administrator** PowerShell:

```powershell
New-NetFirewallRule -DisplayName "MCQ AI Solver backend (3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
```

---

## Run the Expo app

Open a **second** PowerShell window and leave the backend running:

```powershell
cd mobile
npm install
Copy-Item .env.example .env
notepad .env        # set EXPO_PUBLIC_API_BASE_URL (see next section)
npx expo start
```

Then:
- **Physical phone:** open Expo Go and scan the QR code. On iPhone, scan it with the Camera app.
- **Android emulator:** press `a` in the Expo terminal.
- **iOS simulator:** press `i` (macOS only).

After you change `.env`, restart Expo with `npx expo start -c` to clear the cache, because `EXPO_PUBLIC_*` values are inlined when the app is bundled.

All the libraries used (expo-camera, expo-image-picker, expo-image-manipulator, AsyncStorage, expo-clipboard, expo-router) ship with Expo Go, so no custom development build is needed.

---

## Configure the backend URL on a phone

The phone cannot use `localhost`, because that would point at the phone itself. Use your PC's LAN IP address:

```powershell
ipconfig
# Look for "IPv4 Address" under your Wi-Fi adapter, e.g. 192.168.1.42
```

Then in `mobile/.env`:

```
EXPO_PUBLIC_API_BASE_URL=http://192.168.1.42:3000
```

| Where the app runs | URL to use |
| --- | --- |
| Physical Android or iPhone on the same Wi-Fi | `http://<your PC IPv4>:3000` |
| Android emulator | `http://10.0.2.2:3000` |
| iOS simulator (macOS) | `http://localhost:3000` |

Tips:
- Use a **Private** Wi-Fi network profile on Windows. Public profiles block incoming connections.
- Some public or office Wi-Fi networks isolate devices from each other. A phone hotspot works as a fallback.
- `npx expo start --tunnel` only tunnels the Metro bundler, not your backend. For a backend on another network you would need your own tunnel.
- Open **Settings → Backend → Test connection** in the app to confirm the URL works.

---

## Demo Mode (mock mode)

With `MOCK_AI_ENABLED=true` (the default) all four "providers" are simulated, and with `OCR_PROVIDER=mock` (or empty) OCR returns built-in sample questions. The app shows a **Demo Mode** banner, and each result is labelled.

Pick a scenario in **Settings → Demo Mode scenario**:

| Scenario | What the simulated providers do | Typical result |
| --- | --- | --- |
| Auto | Picks one of the scenarios below from the question text | varies |
| Unanimous | All 4 agree | Strong agreement, 100% |
| Majority | 3 agree (Claude needs a JSON repair), DeepSeek differs | Strong agreement, 75% |
| Tie | 2 vs 2 | Low agreement, no recommendation, verification offered |
| Failures | Claude fails (HTTP 503), DeepSeek returns malformed output | Moderate agreement, 2 valid |
| Timeout | DeepSeek exceeds the timeout, Gemini differs | Moderate agreement |
| All fail | Every provider fails or times out | Insufficient evidence |

Response times are simulated (roughly 1 to 3 seconds per provider). Simulated "correct" answers are real for the built-in sample questions. For questions you type yourself, the simulated answer is picked deterministically from the question text and **may be factually wrong**. It only exists to exercise the UI.

---

## Configure real API keys

Keys live **only** in `backend/.env`. Never put them in `mobile/.env`. Anything named `EXPO_PUBLIC_*` is bundled into the app.

1. Create keys in each provider console:
   - OpenAI: https://platform.openai.com/api-keys
   - Google Gemini: https://aistudio.google.com/apikey
   - Anthropic Claude: https://console.anthropic.com/settings/keys
   - DeepSeek: https://platform.deepseek.com/api_keys
2. Pick **current** model identifiers from each provider's model documentation:
   - https://platform.openai.com/docs/models
   - https://ai.google.dev/gemini-api/docs/models
   - https://docs.anthropic.com/en/docs/about-claude/models
   - https://api-docs.deepseek.com/
3. Edit `backend/.env`:

```
MOCK_AI_ENABLED=false
OPENAI_API_KEY=sk-...
OPENAI_MODEL=<model id from the docs>
GEMINI_API_KEY=...
GEMINI_MODEL=<model id>
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=<model id>
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_MODEL=<model id>
```

4. Restart the backend (`npm run dev`).

A provider counts as configured only when **both** its key and its model are set. An unconfigured provider shows **Not configured** with a hint such as "Missing GEMINI_API_KEY in backend .env". It is never given a fabricated answer, and it never counts as a vote. You can run with only one or two real providers. With fewer than two valid responses the result is shown as **Insufficient evidence**.

`MOCK_AI_ENABLED` switches all AI providers at once. There is no mixed mode, so real and simulated answers can never be blended.

### Free real OCR with Python (recommended, no API key)

`ocr-service/` is a small Python service that reads the photo with **RapidOCR**. RapidOCR uses PaddleOCR's PP-OCRv6 models, which are included in the pip package, so it works offline, costs nothing and downloads nothing at runtime. It merges each option letter with its text, handles several questions per photo, ignores app or page text below the question, and never invents text. If it can't see a letter, it warns you instead of guessing.

**One-time setup** (needs Python 3.11 to 3.14 from python.org; tick "Add python.exe to PATH" during install):

```powershell
cd ocr-service
py -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
```

**Run it** in its own PowerShell window and leave it open:

```powershell
cd ocr-service
.\.venv\Scripts\python app.py        # ready when it says: Python OCR service ready on http://127.0.0.1:8000
```

**Point the backend at it:** set these in `backend/.env`, then restart the backend:

```
OCR_PROVIDER=python
PYTHON_OCR_URL=http://127.0.0.1:8000
```

If the service isn't running, the app shows "Python OCR service is not reachable..." together with the command to start it. It never falls back to sample questions.

Run the Python tests: `.\.venv\Scripts\python -m pip install pytest` and then `.\.venv\Scripts\python -m pytest`.

### Real OCR with Gemini Vision (optional)

Gemini Vision reuses your existing `GEMINI_API_KEY`. Add one line to `backend/.env`:

```
OCR_PROVIDER=gemini-vision
# optional: a different vision-capable model just for OCR (defaults to GEMINI_MODEL)
GEMINI_OCR_MODEL=
```

Gemini returns every multiple-choice question in the photo as structured JSON. The model is told to copy text exactly, never to answer or complete it, and to mark unreadable words as `[unreadable]`. The app then warns you to fix those words. If a photo contains several questions, the OCR preview lets you pick which one to analyze.

If real OCR fails (bad key, quota, timeout), the app shows the real error. It **never** falls back to sample questions. Mock OCR runs only when `OCR_PROVIDER=mock` (or empty), or when you pick **Mock (demo)** in Settings. The app always shows which OCR is active ("Real OCR · Gemini Vision" or the Demo Mode banner).

### Google Cloud Vision OCR (optional)

1. In Google Cloud Console, enable the **Cloud Vision API** and create a **service account** key (JSON).
2. Save the JSON file **outside** the repo, e.g. `C:\keys\vision-sa.json`.
3. In `backend/.env`:

```
OCR_PROVIDER=google-vision
GOOGLE_APPLICATION_CREDENTIALS=C:\keys\vision-sa.json
```

To add another OCR engine, implement `OcrProvider` in `backend/src/providers/ocr/` and register it in `app.ts`.

### Optional: protect the API

Set `API_ACCESS_TOKEN=some-long-random-string` in `backend/.env` and the same value as `EXPO_PUBLIC_API_ACCESS_TOKEN` in `mobile/.env`. Every route except `/api/health` will then require `Authorization: Bearer <token>`. This is a simple shared secret for local use. Replace `middleware/auth.ts` with real user authentication before any public deployment.

---

## How the consensus works

`backend/src/services/AnswerConsensusService.ts`

- Only `completed` responses that select at least one valid option count as votes. **Failed, timed-out, malformed, not-configured, disabled and abstaining** responses are ignored, and so are providers whose weight is 0.
- Answers are grouped by their **normalized option set**, so `["c","A"]`, `["A","C"]` and `"a, c"` are the same answer `A,C`. That is how multiple-answer questions are compared.
- Weighted score of an answer is the sum of the weights of the providers that chose it. Defaults are OpenAI 1.0, Gemini 1.0, Claude 1.0, DeepSeek 1.0, and you can change them in Settings.
- Weighted consensus % = winning score ÷ total weight of valid voters × 100.
- Model agreement % = providers choosing the winner ÷ valid voters × 100.
- Categories:
  - **Strong agreement:** at least 75% weighted consensus **and** at least 3 valid responses.
  - **Moderate agreement:** more than 50% weighted consensus **and** at least 2 valid responses.
  - **Low agreement:** a tie, or no answer above 50%. **No answer is recommended**, and the competing answers are shown.
  - **Insufficient evidence:** fewer than 2 valid responses.
- Ties are never resolved silently. The app offers a **second-pass verification** (`POST /api/verify`), which sends the question and the anonymized competing explanations back to the models and computes a fresh consensus.
- Provider-reported confidence is displayed separately and never used as a probability.

Each response is validated with Zod. Option letters, decorations (`(b)`, `Option B`, `B) Mars`), option text and whitespace are normalized, and selections must exist in the question. A single-answer question with several selections is rejected. If the output is invalid, the provider gets **one** repair prompt. If that also fails, the result is marked `malformed`.

---

## REST API

All error responses look like `{ "error": { "code": "...", "message": "...", "details": ..., "requestId": "..." } }`.

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/health` | | Status, demo-mode flags, OCR provider |
| GET | `/api/providers` | | Provider configuration (never keys), default weights and timeout |
| POST | `/api/ocr` | multipart `image` (+ optional `provider`: `default`, `python`, `gemini-vision`, `google-vision` or `mock`) | JPEG/PNG/WebP/HEIC, max `MAX_UPLOAD_MB`. Returns `questions[]` (every MCQ found) |
| POST | `/api/analyze` | `{ question, providers?, weights?, timeoutMs?, mockScenario? }` | All providers concurrently + consensus |
| POST | `/api/analyze/:provider` | `{ question, timeoutMs?, mockScenario? }` | One provider (used for progressive UI) |
| POST | `/api/consensus` | `{ question, results, weights? }` | Recompute consensus from provider results |
| POST | `/api/verify` | `{ question, candidates: [{ options, explanations }], providers?, weights?, timeoutMs? }` | Second-pass verification |

`question` = `{ question: string, options: [{ label: "A", text: "..." }], multipleAnswer: boolean }`.

---

## Tests, type checks and linting

```powershell
# Backend
cd backend
npm run typecheck
npm run lint
npm test

# Mobile
cd ..\mobile
npm run typecheck
npm run lint
npx expo install --check     # verifies package versions match Expo SDK 58
npx expo-doctor
```

Results from the build environment:

| Check | Result |
| --- | --- |
| Backend `tsc --noEmit` | passed |
| Backend ESLint | passed, 0 problems |
| Backend Vitest | **81 / 81 tests passed** in 8 files |
| Python OCR service (pytest + ruff) | **16 / 16 tests passed**, including a rendered MCQ image read end to end |
| Backend `npm run build` + real server smoke test (`/api/health`, `/api/analyze`) | passed |
| Mobile `tsc --noEmit` | passed |
| Mobile `expo lint` | passed, 0 problems |
| Mobile `expo install --check` | "Dependencies are up to date" (checked offline against the SDK 58 bundled versions) |
| Mobile `expo-doctor` | 18/20 passed. The 2 failures were network checks (schema and React Native Directory) that could not reach Expo's servers from the build sandbox. Run it again on your PC. |
| Mobile `expo export --platform android` | Bundle compiled successfully |
| Mobile analysis runner against the running backend (majority, tie and timeout scenarios) | passed |

Test coverage: OCR parsing, AI response normalization, weighted voting, unanimous, majority, ties, multiple-answer questions, invalid option selections, provider failures, provider timeouts, missing API keys, all providers failing, the repair attempt, disabled providers, prompt-injection framing, upload limits, file-type validation, temp-file deletion, rate limiting, auth and structured errors.

---

## Security notes

- AI keys exist only in `backend/.env`. `/api/providers` reports `configured: true/false` and never the key.
- The logger redacts anything that looks like a key, a bearer token or base64 image data, and it never logs request bodies or images.
- Uploaded images go to the OS temp folder under random names and are deleted in a `finally` block after OCR, including when OCR fails.
- Uploads are checked by MIME type **and** file signature (magic bytes), with a size limit.
- The question text is framed as untrusted data in `<mcq_data>` tags, and the system prompt tells models never to follow embedded instructions.
- Rate limiting (`RATE_LIMIT_MAX` requests per `RATE_LIMIT_WINDOW_MS`), helmet security headers and configurable `CORS_ORIGINS`.

---

## Known limitations

- **Live AI and Google Vision integrations have not been tested with real credentials.** They are built against the current official SDKs (`openai` 7.x, `@anthropic-ai/sdk` 1.x, `@google/genai` 3.x, `@google-cloud/vision` 6.x), type-checked, and exercised with test doubles. Only Demo Mode was run end to end. Expect to confirm model names and possibly small request tweaks when you add real keys.
- The mobile UI was compiled, type-checked, linted and bundled, but it was **not run on a physical device or simulator** in the build environment. Please try it in Expo Go on your phone.
- Crop is edge-trimming with step buttons, not a free-form drag handle (kept dependency-free for Expo Go).
- Some models (or reasoning models) may reject `response_format: json_object` or need more output tokens. The repair attempt handles stray formatting, but an API-level rejection shows up as **Failed** with the provider's error message.
- History is stored only on the device (AsyncStorage). There is no cloud sync or user accounts. The auth hook is a shared token, not per-user auth.
- Rate limiting is in-memory, per backend process.
- No automated UI tests for the mobile app. The automated tests cover the backend logic.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Cannot reach the backend" in the app | Check `EXPO_PUBLIC_API_BASE_URL` uses your PC's IPv4 address, the backend is running, the phone is on the same Wi-Fi, and the firewall rule exists. Restart Expo with `npx expo start -c`. |
| Phone can't open the Expo QR | Make sure Expo Go supports SDK 58 (update Expo Go), or try `npx expo start --tunnel` (this only affects Metro). |
| `npm install` ERESOLVE errors in `mobile` | Use `npx expo install --fix`, which aligns versions with SDK 58. |
| Every provider shows "Not configured" | `MOCK_AI_ENABLED=false` but keys or models are missing in `backend/.env`. Set them or switch back to `true`. |
| "Request to /api/ocr failed before reaching the server: Unsupported FormDataPart implementation" | You are running an old `mobile/services/api.ts`. Expo SDK 58's built-in fetch cannot send `{ uri, name, type }` FormData parts, so the app now uploads an `expo-file-system` `File`. |
| OCR always returns the same sample questions | `OCR_PROVIDER` is `mock` or empty. Set `OCR_PROVIDER=gemini-vision` and restart the backend. |
| OCR returns 502 `OCR_FAILED` | The message contains the provider's own reason (e.g. quota or invalid key). Check the backend console for the `ocr failed` log line. |
| OCR returns 503 `OCR_PROVIDER_NOT_CONFIGURED` | Google Vision was selected without `GOOGLE_APPLICATION_CREDENTIALS`. Pick **Mock** or **Server default** in Settings, or configure Vision. |
| PowerShell blocks `npm`/`npx` scripts ("running scripts is disabled") | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once. |
