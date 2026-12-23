<div align="center">

<img src="frontend/public/favicon.svg" width="88" alt="">

# TrackFlow

**From the first beat to release day, in one place.**

TrackFlow is a workspace for small music teams. Plan a release, upload mixes,<br>
leave notes right on the waveform and always know who does what next.

[![Backend tests](https://github.com/Cheer5ul/music-time-manager/actions/workflows/backend-tests.yml/badge.svg?branch=main)](https://github.com/Cheer5ul/music-time-manager/actions/workflows/backend-tests.yml)
![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Android](https://img.shields.io/badge/Android-app-3DDC84?logo=android&logoColor=white)

### [Open the live app →](https://music-time-manager-1.onrender.com/)

[Features](#features) · [Run it locally](#run-it-locally) · [How it is built](#how-it-is-built) · [Docs](#documentation) · [Roadmap](#roadmap)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v3/release-dark.webp">
  <img src="docs/screenshots/v3/release-light.webp" width="900" alt="A release page: steps with dates, a track with three versions, a waveform with marked parts and comments under it">
</picture>

</div>

## Why it exists

A small team usually makes a record across a group chat, a cloud folder and somebody's memory. Files are called `final_final2.wav`, feedback sounds like "the vocal is quiet somewhere in the middle", and nobody remembers when the cover was due.

| Without TrackFlow | With TrackFlow |
|---|---|
| "Which file is the latest mix?" | Every track keeps its versions: `v1`, `v2`, `v3` |
| "It's too loud around the second chorus" | A note on `1:57–2:15`; click it and hear exactly that part |
| "When is mastering due?" | Each release step has a date and shows up in the calendar |
| "I thought you were doing it" | Tasks have assignees, reminders and a "can't do it" button |

## Features

### Notes on the waveform

Drag across the waveform and write what you hear. Notes have replies and a "fixed" mark, and a great moment can be marked too. Switch between mixes and playback continues from the same second, so comparing two versions takes one click.

WAV, FLAC and AIFF files are compressed to MP3 in your browser before upload: a 40 MB WAV becomes about 7 MB.

### Releases, step by step

Beat → Recording → Mixing → Mastering → Cover → Release. Rename the steps, drag them into your own order and tick them off. Move the release date, and all unfinished steps move with it. Releases can belong to a project or only to you.

### Tasks and calendar

Your tasks from all projects sit next to your personal list. Tasks can have subtasks, a duration and several people. If you can't do one, offer it to a teammate instead of letting it go overdue.

<p align="center">
  <img src="docs/screenshots/v3/calendar.webp" width="850" alt="A month calendar with tasks and release steps, and the list for the selected day">
</p>

### Beats that don't get lost

Every project has a shelf of beats. Search by name, tempo or key, listen in the list, and take a beat so nobody else writes on it.

<p align="center">
  <img src="docs/screenshots/v3/beats.webp" width="850" alt="The beats tab: search, filters by tempo and key, and an open player">
</p>

### Feed and learning

<table>
  <tr>
    <th width="50%">Feed</th>
    <th width="50%">Learning</th>
  </tr>
  <tr>
    <td valign="top"><img src="docs/screenshots/v3/feed.webp" alt="The feed: a post with cover art and a post with a track"></td>
    <td valign="top"><img src="docs/screenshots/v3/learning.webp" alt="Cheat sheets: delay times by tempo and a frequency guide"></td>
  </tr>
  <tr>
    <td valign="top">Share a rough mix, a studio video or the finished cover with everyone on TrackFlow. Likes and comments included.</td>
    <td valign="top">Video lessons in the order the work is done, plus cheat sheets: delay and reverb times for your tempo, frequencies, loudness.</td>
  </tr>
</table>

### In your pocket

<table>
  <tr>
    <td width="270"><img src="docs/screenshots/v3/phone-track.webp" width="250" alt="A track with notes on a phone"></td>
    <td width="270"><img src="docs/screenshots/v3/phone-tasks.webp" width="250" alt="My tasks on a phone in the dark theme"></td>
    <td valign="top">
      The site works on any phone. The Android app adds:
      <br><br>
      <b>Reminders on time.</b> The phone sets them itself, so they don't depend on the server. Snooze right from the notification.
      <br><br>
      <b>Offline viewing.</b> Your last tasks open without a connection.
      <br><br>
      <b>Built-in updates.</b> The app offers the new version by itself.
    </td>
  </tr>
</table>

**Also inside:** live updates without a reload · notifications in the app and in Telegram · invite codes · light and dark themes · English and Russian.

## Run it locally

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download), [Node.js](https://nodejs.org/) and Docker.

**1. Get the code and start a database**

```sh
git clone https://github.com/Cheer5ul/music-time-manager.git
cd music-time-manager
docker run -d --name trackflow-pg -e POSTGRES_PASSWORD=devpass -p 5432:5432 postgres:17-alpine
```

**2. Configure and start the API** (it creates the tables itself)

```sh
cd backend/music-time-manager.API
dotnet user-secrets set "ConnectionStrings:MusicTimeManagerDbContext" "Host=localhost;Port=5432;Database=trackflow;Username=postgres;Password=devpass"
dotnet user-secrets set "JwtOptions:SecretKey" "local-dev-only-secret-key-long-enough-for-hs256"
dotnet user-secrets set "JwtOptions:ExpiresHours" "12"
dotnet user-secrets set "TelegramOptions:BotToken" "123456:placeholder"
dotnet user-secrets set "Admin:Username" "admin"
dotnet dev-certs https --trust
dotnet run --launch-profile https
```

**3. Start the frontend** in a second terminal, from the repository root

```sh
cd frontend
npm install
npm run dev
```

**4. Create your account.** Open <http://127.0.0.1:5173> and sign up as `admin`. No email is sent locally: the code is printed in the API console. Then restart the API once, and this account becomes the site admin, who approves everyone else.

> [!NOTE]
> With the placeholder Telegram token the API logs "Telegram is unavailable". That is expected, everything else works. Uploading tracks, beats and media needs file storage, see below.

<details>
<summary><b>Optional settings: file storage, Telegram, email</b></summary>

<br>

Set them with `dotnet user-secrets` as above, or as environment variables with `__` instead of `:`.

| Setting | What it turns on |
|---|---|
| `Storage:Endpoint`, `Storage:Region`, `Storage:Bucket`, `Storage:KeyId`, `Storage:ApplicationKey` | Tracks, beats and feed media. Any S3-compatible storage works. CORS rules for Backblaze B2: [`b2-cors.json`](docs/ru/b2-cors.json) |
| `TelegramOptions:BotToken`, `TelegramOptions:BotUsername` | Telegram notifications |
| `Email:ApiKey`, `Email:From` | Real emails through [Brevo](https://www.brevo.com/). Required in production: sign-up codes are sent by email |
| `VITE_API_URL` (in `frontend/.env`) | The API address, if it is not `https://localhost:7075` |

</details>

<details>
<summary><b>Run the tests</b></summary>

<br>

Docker must be running: the tests start their own PostgreSQL and MinIO containers.

```sh
cd backend
dotnet test
```

</details>

With the API running, Swagger UI is at <https://localhost:7075/swagger>.

## How it is built

```mermaid
flowchart LR
    Web["Web app<br/>React + TypeScript"] --> API
    Android["Android app<br/>Capacitor"] --> API
    API["API<br/>ASP.NET Core"] --> DB[("PostgreSQL")]
    API -. "live events (SSE)" .-> Web
    API --> TG["Telegram"]
    API --> Mail["Email"]
    Web <== "audio, signed links" ==> S3[("S3 storage")]
```

Audio never passes through the API. It signs a short-lived link, and the browser talks to the storage directly.

| Part | Technology |
|---|---|
| Backend | ASP.NET Core (.NET 10), EF Core, PostgreSQL |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, Framer Motion |
| Audio and video | wavesurfer.js, lamejs in a Web Worker, Mediabunny |
| Android | Capacitor 9, native reminders in Java |
| Tests | xUnit, Testcontainers; 140+ tests |
| Hosting | Render, Neon (PostgreSQL), Backblaze B2 (files) |

<details>
<summary><b>Architecture</b></summary>

<br>

The backend is split into layers:

```
backend/
├── music-time-manager.Core             Domain models, rules, errors. Knows nothing about the database
├── music-time-manager.Application      Services: what the app can do
├── music-time-manager.Persistence      EF Core, repositories, migrations
├── music-time-manager.Infrastructure   JWT, password hashing, S3, Telegram, email
├── music-time-manager.API              Controllers, DTOs, startup
└── music-time-manager.Tests            Tests against the real API

frontend/
├── src/                                React app, API hooks, MP3 worker
└── android/                            Android shell and native reminders
```

- **Expected failures are values, not exceptions.** Services return a result with a stable error code such as `Track.InvalidFile`, and the frontend translates it.
- **Overdue is computed, not stored.** It is worked out on every read, so no background job has to keep it correct.
- **Waveforms are computed once,** in the browser at upload, so a track is drawn without downloading the audio.

</details>

<details>
<summary><b>Security</b></summary>

<br>

- The access token lives in an `HttpOnly` cookie that JavaScript cannot read. Requests that change data also need a CSRF header.
- Refresh tokens rotate, are stored hashed, and are revoked when the password changes.
- Every project query checks membership. An outsider gets 404, not even a hint that the project exists.
- Files are private. An upload link is signed for one exact file, and the server checks its size and signature before accepting it.
- Sign-up, sign-in and emailed codes have their own rate limits.

</details>

## Documentation

| Document | What is inside |
|---|---|
| [Requirements](docs/en/01-requirements.md) | User flows and business rules |
| [Database design](docs/en/02-database-design.md) | The schema, and why it looks this way |
| [API design](docs/en/03-api-design.md) | Endpoints, conventions, status codes |
| [Feature notes](docs/ru) | Plans and decisions for each feature (in Russian) |

## Roadmap

- [x] Releases, tracks and notes on the waveform
- [x] Feed, beats, task handoff
- [x] Android app with reminders and updates
- [x] Learning: lessons and cheat sheets
- [x] Sign-up by email and password recovery
- [ ] "How it was mixed" notes on a release
- [ ] Plugin catalog
- [ ] Push notifications and an iPhone app

---

<div align="center">

See how the project grew: [README v1](docs/readme-history/README-2026-09-v1.md) · [README v2](docs/readme-history/README-2026-12-v2.md)

</div>
