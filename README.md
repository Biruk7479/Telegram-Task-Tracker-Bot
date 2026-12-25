# Telegram Task Tracker Bot

A comprehensive productivity tool combining a Telegram bot for task management and a Next.js web dashboard for visualization and gamification.

## Project Overview

This application helps users track daily and weekly tasks, build streaks, and compete with a partner through an XP-based gamification system. It consists of three main components:
1. **Telegram Bot**: Interface for adding tasks, logging completions, and receiving notifications.
2. **REST API**: Backend service managing data persistence and business logic.
3. **Web Dashboard**: Frontend interface for viewing calendars, statistics, and streaks.

## Features

- **Task Management**: Create daily, weekly, custom, or one-time tasks.
- **Gamification**: Earn XP for completions, level up, and maintain streaks.
- **Weekly Competition**: Compete with a partner for the highest weekly XP score.
- **Penalty System**: Automated penalties for missed tasks and weekly losers.
- **Visual Dashboard**: Interactive calendar view and statistical breakdown.
- **Dark Mode**: Fully supported dark theme for the web interface.

## Tech Stack

- **Backend**: Node.js, Express.js
- **Database**: MongoDB (Mongoose)
- **Bot Framework**: node-telegram-bot-api
- **Frontend**: Next.js 14, Tailwind CSS
- **Scheduling**: node-cron

## Prerequisites

- Node.js (v18 or higher)
- MongoDB Database (Local or Atlas)
- Telegram Bot Token (from @BotFather)

## Installation

1. Clone the repository.
2. Install dependencies for the root project (Bot & API):
   ```bash
   npm install
   ```
3. Install dependencies for the web dashboard:
   ```bash
   cd web
   npm install
   cd ..
   ```

## Configuration

Create a `.env` file in the root directory with the following variables:

```
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
MONGODB_URI=your_mongodb_connection_string
TELEGRAM_GROUP_CHAT_ID=your_group_chat_id
PORT=3001

# The two members (only these Telegram ids can use the bot or the API)
USER1_ID=
USER1_NAME=
USER2_ID=
USER2_NAME=

# API login: each member's own password, and the secret that signs tokens
USER1_PASSWORD=
USER2_PASSWORD=
API_SECRET=a_long_random_string

# Dashboard link used in bot messages
WEB_URL=https://your-dashboard.example
```

Create a `.env` file in the `web/` directory:

```
NEXT_PUBLIC_API_URL=http://localhost:3001/api
```

## Running the Application

To run all services (Bot, API, and Web Dashboard) simultaneously:

```bash
npm start
```

This command executes:
- Bot Service
- API Server (Port 3001)
- Next.js Web Server (Port 3000)

## Mobile app

`mobile/` is an Expo (React Native) Android app with the one-screen Board and nine
home-screen widgets you can tick tasks from. See [mobile/README.md](mobile/README.md) for building
and releasing the APK; the website's `/download` page serves the APK from `web/public/app/` and always offers the version in `latest.json`.

## How scoring works

Every scheduled task becomes one **occurrence** per person per day (`pending → done | missed | ignored | excused`).
The bot, website, app and widgets all read and write these.

**Both start every week on 100 points and lose points for tasks not done.** Each day is worth 15 points
(`rules.penalty.ignored`) to each person, split evenly over that person's tasks that day. A task still
unanswered when the day closes costs its full share; saying No, or a counter task (`target`, e.g. 2 job
applications) short of its target, costs `rules.penalty.missed / ignored` (⅔) of it. Done and excused tasks
(2 per week) cost nothing. So skipping 2 of 5 tasks costs 6, 2 of 7 costs 4.3, and ignoring a whole day
costs anyone 15. There is no floor (a whole week ignored ends on −5), so there is always a lower score.
The higher score when the week settles levels up; the lower one gets a random dare from the dare list, which
both of you can edit in the app (Week tab), on the website (`/dares`) or read with `/dares` in the bot. The
list starts with the samples in `bot/data/rewards.json`. The API also reports `atStake`: what today's open
tasks would cost if the day closed now.

- A day stays open until **06:00 the next morning**, then closes. Closing catches up after downtime;
  days the server was down for entirely are `void` and don't count.
- Each week (Monday–Sunday) settles once, on Monday at 06:00, after Sunday closes.
- Pooled tasks (`mode: "pooled"`) have one result shared by both.
- One-time tasks are archived automatically once their day has closed.
- Rules live in `bot/config.js` under `rules`.

## Telegram bot

Reminders go to the group chat, one message per person per minute (several tasks due at once become one
checklist). Every morning (07:30) and evening (21:30) each of you gets a **live checklist**: every task is a
button, tap to tick, tap again to untick, and the message redraws in place. `/today` sends yours on demand,
`/app` links to the phone app's download page. Change the times with `DIGEST_MORNING` / `DIGEST_EVENING`.

## Keeping the server awake (cPanel / LiteSpeed)

The host runs the app with LiteSpeed's `lsnode`, which stops it after 300 seconds without a request. That
also stops the bot and its scheduler (no reminders, days never close). A cPanel cron job that pings the API
every 2 minutes keeps it running (every 5 minutes is too close to the 300-second limit):

```
*/2 * * * * curl -fsS -m 30 https://aauaiandrobotics.com/repositories/private/backendAdvanced-telegram-task-tracker/api/health > /dev/null 2>&1
```

### Deploying an update

```bash
cd ~/repositories/private/backendAdvanced-telegram-task-tracker && git pull --ff-only origin main
pkill -f 'lsnode:.*backendAdvanced-telegram'   # the next request starts it with the new code
curl -s https://aauaiandrobotics.com/repositories/private/backendAdvanced-telegram-task-tracker/api/health
```

The process title is cut short (`lsnode:/home/…/backendAdvanced-telegram-task-t`), so match only the start
of the folder name; check with `ps -eo pid,lstart,args | grep lsnode` that the start time changed.
`touch tmp/restart.txt` is not enough here: with the keep-alive running, the old process never goes idle,
so it keeps serving the old code.

## Upgrading existing data

Run once after deploying, any time except Monday 00:00–06:00:

```bash
npm run migrate            # dry run: shows what would change
npm run migrate -- --apply # copies old completions into occurrences, keeps this week's XP as-is
npm run seed -- --apply    # optional: loads the notebook structure, starter tasks and savings goal
```

## API

Everything under `/api` is private: send `Authorization: Bearer <token>` from `POST /api/auth/login { password }`. Only `/api/health`, the login itself and the Google callback work without it. The website asks for the password once per device; only `/download` is open.

| Method | Path | What |
| --- | --- | --- |
| POST | `/api/auth/login` | `{ password }` → `{ token, user }` |
| GET | `/api/board` | Everything for the one-screen board and widgets |
| GET | `/api/day?date=` | Both members' occurrences for a day |
| GET | `/api/range?from=&to=` | Per-day summary for both members (calendars, widgets; max 62 days) |
| GET | `/api/week?week=` | Scores (`score.points`, `lost`, `atStake`, done/due), missed tasks and excuses left |
| POST | `/api/occurrences/mark` | `{ taskId, date?, action: done\|missed\|excused\|undo\|progress, amount? }` |
| GET/POST/PUT/DELETE | `/api/dares`, `/api/dares/:id` | The dare list (GET also returns dares still owed) |
| POST | `/api/dares/owed/done` | `{ userId, index, dare }` marks an owed dare done |
| GET/POST | `/api/goals`, `/api/goals/:id/contribute` | Shared goals such as combined savings |
| GET | `/api/structure` | Categories ("areas") by owner (`li` / `zen` / `lizen` = shared) |
| POST | `/api/structure/areas` | `{ owner, area }` adds a category (an existing name, any case, comes back with 200) |
| GET/POST/PUT/DELETE | `/api/tasks` | Tasks (`target`, `unit`, `mode`, `area`, `item`, `startDate` optional). An `area` that does not exist yet is added to the assignees' list |

## Tests

```bash
npm test   # unit tests
# integration tests need a throwaway MongoDB:
docker run -d --rm --name duo-test-mongo -p 127.0.0.1:27099:27017 mongo:7
TEST_MONGODB_URI=mongodb://127.0.0.1:27099/duo_test npm test
```

## Project Structure

```
.
├── bot/
│   ├── api/          # Express server endpoints
│   ├── data/         # Static data (rewards, etc.)
│   ├── database/     # Mongoose models and connection
│   ├── scripts/      # One-off migration and seed scripts
│   ├── services/     # Business logic (occurrences, scheduling, tasks, users)
│   ├── utils/        # Timezone-safe date helpers
│   └── index.js      # Bot entry point and scheduler
├── test/             # node:test unit and integration tests
├── mobile/           # Expo Android app and home-screen widgets
├── web/
│   ├── app/          # Next.js app router pages
│   ├── components/   # React UI components
│   └── lib/          # API client utilities
└── package.json      # Root configuration
```

## License

This project is licensed under the MIT License.
