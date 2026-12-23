<div align="center">

<img src="frontend/public/favicon.svg" width="88" alt="">

# TrackFlow

**From the first beat to release day, in one place.**

A workspace for small music teams: releases, mixes, notes and tasks.

[![Backend tests](https://github.com/Cheer5ul/music-time-manager/actions/workflows/backend-tests.yml/badge.svg?branch=main)](https://github.com/Cheer5ul/music-time-manager/actions/workflows/backend-tests.yml)
![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Android](https://img.shields.io/badge/Android-app-3DDC84?logo=android&logoColor=white)

### [Open the live app →](https://music-time-manager-1.onrender.com/)

[Features](#features) · [Run it locally](#run-it-locally) · [How it is built](#how-it-is-built)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v3/release-dark.webp">
  <img src="docs/screenshots/v3/release-light.webp" width="900" alt="A release page: steps with dates, a track with three versions, a waveform with marked parts and comments under it">
</picture>

</div>

## Why it exists

| Without TrackFlow | With TrackFlow |
|---|---|
| "Which file is the latest mix?" | Every track keeps its versions: `v1`, `v2`, `v3` |
| "It's too loud around the second chorus" | A note on `1:57–2:15`: click it and listen |
| "When is mastering due?" | Every step has a date in the calendar |
| "I thought you were doing it" | Tasks show who does what, and by when |

## Features

- **Notes on the waveform.** Drag across a part and write what you hear.
- **Mix versions.** Switch between them without losing your place.
- **Releases by steps.** Move the release date, and unfinished steps move with it.

### Tasks and calendar

Everything you have to do, from all projects, in one place.

<p align="center">
  <img src="docs/screenshots/v3/calendar.webp" width="850" alt="A month calendar with tasks and release steps, and the list for the selected day">
</p>

### Beats that don't get lost

Search by name, tempo or key, listen, and take the one you want.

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
    <td valign="top">Share a mix, a video or a cover.</td>
    <td valign="top">Video lessons and mixing cheat sheets.</td>
  </tr>
</table>

### In your pocket

<table>
  <tr>
    <td><img src="docs/screenshots/v3/phone-track.webp" width="170" alt="A track with notes on a phone"></td>
    <td><img src="docs/screenshots/v3/phone-tasks.webp" width="170" alt="My tasks on a phone in the dark theme"></td>
    <td width="300">
      <b>Works on any phone</b><br>
      Open the site, nothing to install.
      <br><br>
      <b>Android app: reminders</b><br>
      They ring on time, even offline.
      <br><br>
      <b>Android app: offline</b><br>
      Your latest tasks are always there.
      <br><br>
      <b>Android app: updates</b><br>
      New versions install from the app.
    </td>
  </tr>
</table>

### And more

<details>
<summary><b>Everything else it can do</b></summary>

- **Notes:** replies, a "fixed" mark, and a "great moment" mark for the parts you love.
- **Uploads:** WAV, FLAC and AIFF are compressed to MP3 in the browser, so a 40 MB file becomes about 7 MB.
- **Tasks:** subtasks, duration, several people. Can't do one? Offer it to a teammate.
- **Releases:** shared with the team or only yours. Rename the steps and drag them into your own order.
- **Beats:** take a beat so nobody else writes on it, discuss it, or share it to the feed.
- **Notifications:** in the app and in Telegram.
- **Teams:** projects with invite codes. Changes by teammates appear without a reload.
- **Look:** light and dark themes, English and Russian.

</details>

## Run it locally

<details>
<summary><b>Show the steps</b></summary>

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

With the placeholder Telegram token the API logs "Telegram is unavailable". That is expected, everything else works. Uploading tracks, beats and media needs file storage, see below.

**Optional settings**

Set them with `dotnet user-secrets` as above, or as environment variables with `__` instead of `:`.

| Setting | What it turns on |
|---|---|
| `Storage:Endpoint`, `Storage:Region`, `Storage:Bucket`, `Storage:KeyId`, `Storage:ApplicationKey` | Tracks, beats and feed media. Any S3-compatible storage works. CORS rules for Backblaze B2: [`b2-cors.json`](docs/ru/b2-cors.json) |
| `TelegramOptions:BotToken`, `TelegramOptions:BotUsername` | Telegram notifications |
| `Email:ApiKey`, `Email:From` | Real emails through [Brevo](https://www.brevo.com/). Required in production: sign-up codes are sent by email |
| `VITE_API_URL` (in `frontend/.env`) | The API address, if it is not `https://localhost:7075` |

**Run the tests** (Docker must be running)

```sh
cd backend
dotnet test
```

Swagger UI: <https://localhost:7075/swagger>

</details>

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

<details>
<summary><b>Tech stack</b></summary>

| Part | Technology |
|---|---|
| Backend | ASP.NET Core (.NET 10), EF Core, PostgreSQL |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, Framer Motion |
| Audio and video | wavesurfer.js, lamejs in a Web Worker, Mediabunny |
| Android | Capacitor 9, native reminders in Java |
| Tests | xUnit, Testcontainers; 140+ tests |
| Hosting | Render, Neon (PostgreSQL), Backblaze B2 (files) |

</details>

<details>
<summary><b>Architecture</b></summary>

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

- The access token lives in an `HttpOnly` cookie that JavaScript cannot read. Requests that change data also need a CSRF header.
- Refresh tokens rotate, are stored hashed, and are revoked when the password changes.
- Every project query checks membership. An outsider gets 404, not even a hint that the project exists.
- Files are private. An upload link is signed for one exact file, and the server checks its size and signature before accepting it.
- Sign-up, sign-in and emailed codes have their own rate limits.

</details>

## What's next

"How it was mixed" notes on a release · plugin catalog · push notifications · iPhone app

---

<div align="center">

[Requirements](docs/en/01-requirements.md) · [Database](docs/en/02-database-design.md) · [API](docs/en/03-api-design.md) · [Feature notes (Russian)](docs/ru)

Older versions of this page: [v1](docs/readme-history/README-2026-09-v1.md) · [v2](docs/readme-history/README-2026-12-v2.md)

</div>
