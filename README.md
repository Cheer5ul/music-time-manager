# 🎵 TrackFlow

A workspace for a small music team: plan a release step by step, upload mixes, and leave notes right on the waveform. Tasks, calendar and live updates come with it.

![.NET](https://img.shields.io/badge/.NET-10-512BD4?style=for-the-badge&logo=dotnet&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Backblaze B2](https://img.shields.io/badge/Backblaze-B2-E21E29?style=for-the-badge&logo=backblaze&logoColor=white)
![Tests](https://img.shields.io/badge/tests-110%20integration-2EA44F?style=for-the-badge)

**[🔗 Live demo](https://music-time-manager-1.onrender.com/)**

<p align="center">
  <img src="docs/screenshots/v2/release.png" width="900" alt="A release: step circles, a track with versions, waveform and timecoded notes">
</p>

## ✨ What it does

### 💿 Releases
- A release is a row of **step circles** (Beat → Recording → Mixing → Mastering → Cover → Release) with deadlines spread from today to the release day. Rename, reorder by dragging, tick them off.
- Moving the release date shifts every unfinished step with it.
- **Personal releases** for solo work, and a **Releases** page that shows personal and project releases together.

<p align="center">
  <img src="docs/screenshots/v2/releases.png" width="900" alt="All releases: personal and project ones">
</p>

### 🎧 Tracks, versions and notes on the waveform
- Each track keeps its mix versions (`v1`, `v2`, …). Switching versions **keeps the playhead and keeps playing**, so you can A/B two mixes at the same spot.
- Drag across the waveform to mark a part, then leave a **note** ("kick and bass fight here") or a **great moment** ("this drop is huge"). Click a timecode to play exactly that part.
- Replies, "mark fixed", an "edited" mark, and notes left on older versions.
- WAV, FLAC and AIFF are **compressed to MP3 in the browser** (Web Worker, 256 kbps) before upload: a 40 MB WAV becomes about 7 MB, and playback stays smooth.
- Files go straight from the browser to Backblaze B2 through signed URLs. The waveform is computed at upload and stored, so playback never downloads the file just to draw it.

<p align="center">
  <img src="docs/screenshots/v2/track-dark.png" width="900" alt="Track player in dark mode">
</p>

### ✅ Tasks and calendar
- My tasks across all projects and a personal list, grouped into Today / Next 7 days / Later.
- Tasks with duration, subtasks and several assignees; the hour-by-hour day view supports drag-to-reschedule.
- Overdue is computed on every read, never stored. Recreating a missed task links the new one to the original.

<p align="center">
  <img src="docs/screenshots/v2/my-tasks.png" width="900" alt="My tasks">
</p>
<p align="center">
  <img src="docs/screenshots/v2/calendar.png" width="900" alt="Calendar">
</p>

### 📰 Feed
A shared feed for everyone on TrackFlow: text posts with up to four photos or videos, or a track with a waveform player.
- Videos are compressed in the browser before upload (H.264 720p, like messengers do), so a 12 MB clip lands as about 2 MB.
- Photos are resized to WebP, music is kept or encoded to MP3; the server checks size, type and file signature before a post goes live.
- Likes, comments, a lightbox for photos and video, and endless scroll that loads 20 posts at a time.

<p align="center">
  <img src="docs/screenshots/v2/feed.png" width="900" alt="Feed: a post with a track and a post with a video">
</p>

### 🥁 Free beats
Every project has a shelf of beats the team can write on.
- Upload by drag-and-drop with optional BPM and key; listen right in the list.
- Search by title or author, filter by BPM range, key and free / taken.
- "Take" a beat so nobody else writes on it, and turn it into a task in one click.
- Share a beat to the feed: the post gets its own copy, the beat stays in the project.

<p align="center">
  <img src="docs/screenshots/v2/beats-list.jpg" width="900" alt="Beats tab: list with filters and an open player">
</p>

### 📱 On a phone

<p align="center">
  <img src="docs/screenshots/v2/mobile-track.png" width="260" alt="Track on a phone">
  &nbsp;&nbsp;
  <img src="docs/screenshots/v2/mobile-tasks.png" width="260" alt="My tasks on a phone, dark mode">
</p>

### 🤖 Android app
The same React app in a native shell (Capacitor), with what a browser can't do:
- **Reminders set by the phone itself**, so they arrive on time even while the server sleeps. Several per task, like "a day before + 30 min + 10 min". **Snooze 5 min** and **Dismiss** work right in the notification shade; marking a task done stays with the person.
- **Stays signed in**: rotating refresh tokens, 60 days.
- **Offline viewing**: the last tasks are kept on the phone and shown while the server wakes up or there is no network.
- Back gesture and button, own launcher icon, a debug APK built by GitHub Actions.

<p align="center">
  <img src="docs/screenshots/v2/mobile-reminder.png" width="320" alt="A task reminder in the notification shade with Snooze and Dismiss">
  &nbsp;&nbsp;
  <img src="docs/screenshots/v2/mobile-task-form.png" width="260" alt="New task form: due date, duration and several reminders">
  &nbsp;&nbsp;
  <img src="docs/screenshots/v2/mobile-offline.png" width="260" alt="Saved tasks shown without a connection">
</p>
<p align="center">
  <img src="docs/screenshots/v2/mobile-icon.png" width="420" alt="TrackFlow icon on the home screen">
</p>

### 🧩 Also inside
- Projects with invite codes, members and roles; accounts approved by a site admin.
- **Live updates** over Server-Sent Events: a change by a teammate shows up without a reload.
- Telegram notifications, onboarding tour, English and Russian UI, light and dark themes.

## 🏗️ Architecture

- Clean layers: `Core` (domain models, rules, Result pattern) → `Application` (services) → `Persistence` (EF Core, repositories, migrations) → `Infrastructure` (JWT, hashing, S3 storage, Telegram) → `API` (controllers, DTOs).
- Domain models are separate from EF Core entities; `Core` knows nothing about the ORM.
- Expected failures are results with stable error codes (`Track.InvalidFile`, `Storage.NotConfigured`, …), which the frontend localizes. A global exception handler covers the rest.
- Project isolation everywhere: every query takes the project id, and non-members get 404.
- Migrations apply on startup.

### 🔐 Security
- JWT in an `HttpOnly`, `Secure`, `SameSite` cookie, never visible to JavaScript; a CSRF header on state-changing requests.
- Short access token plus a rotating refresh token (stored hashed, limited to `/auth`); a ban, a refusal or a password change ends every session.
- Separate rate limits for reads and writes, plus a stricter one for login.
- Audio is private: short-lived signed URLs only. An upload URL is signed for one exact file (path, type, size and MD5), and the server checks the stored file (size, type, audio signature) before a version counts.

### 🧪 Tests
110 integration tests run the real API against throwaway PostgreSQL and MinIO containers (Testcontainers), including project isolation, permissions and storage cleanup.

## 🧰 Tech Stack

| Layer | Technology |
|---|---|
| API | ASP.NET Core (.NET 10) |
| Database | PostgreSQL via EF Core / Npgsql |
| File storage | Backblaze B2 (S3 API, AWS SDK) |
| Auth | JWT in a cookie |
| Frontend | React 19, TypeScript, Vite |
| Mobile | Capacitor 9 (Android), native reminders in Java (AlarmManager) |
| Data | TanStack Query, Axios, Server-Sent Events |
| Audio | wavesurfer.js, lamejs (MP3 in a Web Worker) |
| UI | Tailwind CSS, Framer Motion, i18next |
| Tests | xUnit, Testcontainers (PostgreSQL, MinIO) |
| Hosting | Render (API + frontend), Neon (Postgres) |

## 📁 Project Structure

```
backend/
├── music-time-manager.API              # Controllers, DTOs, composition root
├── music-time-manager.Application      # Services
├── music-time-manager.Core             # Domain models, rules, errors
├── music-time-manager.Infrastructure   # JWT, hashing, S3 storage, Telegram
├── music-time-manager.Persistence      # EF Core, repositories, migrations
└── music-time-manager.Tests            # Integration tests (Testcontainers)

frontend/src/                            # React app, API hooks, MP3 worker
frontend/android/                        # Android shell (Capacitor) and native reminders

docs/
├── en/                                  # Requirements, DB design, API design
├── ru/                                  # Design notes, handoff, feature docs
├── screenshots/                         # Current (v2) and old screenshots
└── readme-history/                      # Earlier versions of this README
```

## 🚀 Getting Started

**Prerequisites:** [.NET 10 SDK](https://dotnet.microsoft.com/download), [Node.js](https://nodejs.org/), Docker.

1. Start PostgreSQL:
   ```
   docker run -d --name trackflow-pg -e POSTGRES_PASSWORD=devpass -p 5432:5432 postgres:17-alpine
   ```
2. Configure the API (environment variables or user secrets):
   - `ConnectionStrings__MusicTimeManagerDbContext`
   - `JwtOptions__SecretKey`, `JwtOptions__ExpiresHours`
   - `Admin__Username`: this account becomes the site admin
   - optional: `TelegramOptions__BotToken`, `TelegramOptions__BotUsername`
   - optional, for tracks: `Storage__Endpoint`, `Storage__Region`, `Storage__Bucket`, `Storage__KeyId`, `Storage__ApplicationKey` (any S3-compatible storage; B2 CORS rules are in [`docs/ru/b2-cors.json`](docs/ru/b2-cors.json))
3. Run the API (migrations apply on startup):
   ```
   cd backend/music-time-manager.API
   dotnet run
   ```
4. Run the frontend:
   ```
   cd frontend
   npm install
   npm run dev
   ```
5. Run the tests (Docker must be running):
   ```
   cd backend
   dotnet test
   ```

Swagger UI is available at `/swagger` in the Development environment.

## 📚 Documentation

| Doc | Covers |
|---|---|
| [`01-requirements.md`](docs/en/01-requirements.md) | Functional requirements, user flows, business rules |
| [`02-database-design.md`](docs/en/02-database-design.md) | ER diagram, schema, and *why* each design choice was made |
| [`03-api-design.md`](docs/en/03-api-design.md) | REST contract, DTOs, conventions, status codes |

Feature notes and the current plan are in [`docs/ru`](docs/ru) (Russian).

## 🕰️ History

The first version of this README, from before the music rework: [`docs/readme-history/README-2026-09-v1.md`](docs/readme-history/README-2026-09-v1.md).

## 🗺️ Roadmap

- [x] Releases with steps
- [x] Tracks, versions, notes on the waveform
- [x] Personal releases
- [x] News feed: posts with photos, video and music, likes, comments
- [x] Android app with local reminders and offline viewing
- [ ] App updates banner, signed release APK, push events (FCM), iPhone
- [x] Free beats in projects: take, search, share to the feed
- [ ] Engineer tools: plugin chains, references
