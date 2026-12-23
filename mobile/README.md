# Lizen — Android app and widgets

The mobile companion to the task tracker: one Board screen with everything on
it, a split-day calendar, task management, the weekly duel, and nine home-screen
widgets you can tick tasks from. It talks to the same API as the bot and the website (`bot/api/server.js`).

## Screens

| Tab | What it shows |
| --- | --- |
| **Board** | Everything at once, no scrolling: the duel, both of your days side by side, this week, savings, the next deadline and the latest activity. Tap your task to mark it (counters go +1); long-press for *Not done*, *Excuse*, *Undo*. |
| **Calendar** | The month, each day split diagonally between you; tap a day for both lists. |
| **Tasks** | Every task grouped as Shared / Zen / Lily, with areas from the notebook structure. |
| **Week** | Scores, every missed task this week, excuses left, last week's result, the rules. |
| **Widgets** | Live previews of every widget, their look (theme, glass/solid/colorful, transparency, accent, text size, finished tasks), *Add to home screen*, sync status and app updates. |

## Widgets

Long-press the home screen → Widgets → **Lizen**, or use *Add to home screen* on the app's Widgets tab.
All of them resize and redraw whenever the app refreshes; Android also refreshes them every 30 minutes.

| Widget | Default size | What it shows |
| --- | --- | --- |
| My today | 4×2 | Reminder-style checklist that scrolls: tap a circle to tick, tap again to untick, + to add a task |
| Next up | 2×2 | The next open task and a big Done (or +1) button |
| Progress | 2×2 | Today's ring with the % done, this week's score and your shared streak |
| Together | 4×2 | Both of your rings side by side, week scores, latest activity |
| Everything | 4×4 | Scores, both checklists, the week, savings and the next deadline |
| Weekly duel | 4×1 | Both weekly scores and who is ahead |
| Partner | 4×2 | Your partner's ring, what they just did, and their list |
| Week | 4×1 | This week's split-day cells, shared streak, savings bar |
| Month | 4×2 | The month as split-day cells |

**Ticking from a widget** is saved on the phone first (an outbox in AsyncStorage) and every widget
redraws from it instantly; the tick is then sent to the server, and anything that could not be sent
(server asleep, no signal) is retried on the next refresh or when the app opens. The Widgets tab shows
how many ticks are waiting and a log of anything that went wrong.

**My today and Everything are native widgets** (`modules/lizen-widgets`, Kotlin). They run in a
small separate process (`:widget`) that never starts React Native, so a tick redraws in well under a
second even when the app is closed. They keep their own files (login, look, board, outbox) in the
app's no-backup folder, which the app fills through `src/widgets/native.ts` after every refresh; they
send their own ticks and fetch the board themselves. Their layouts are generated: edit
`modules/lizen-widgets/scripts/gen_layouts.py` and run it. `plugins/withWidgetProcess.js` makes
`MainApplication` skip React Native in the `:widget` process. The other widgets are still drawn by
JavaScript (`src/widgets/`) with react-native-android-widget.

## Logging in

Use your own password (`USER1_PASSWORD` / `USER2_PASSWORD` on the server) and the
server address — the same base the website calls, including any base path. To
prefill the server field, set `EXPO_PUBLIC_API_URL` in `mobile/.env` for local
runs, or as an EAS environment variable for cloud builds:

```bash
npx eas-cli@latest env:create --name EXPO_PUBLIC_API_URL --value https://your-server.example --environment preview
```

## Building an installable APK

Widgets need a real build (they don't run in Expo Go). Two ways:

**Locally** (Android SDK + JDK 21), signed with the release key in `~/keys/lizen-release.jks`
(its passwords are in `~/keys/lizen-release.properties` — keep both safe; every future update
must be signed with the same key or Android refuses to install it over the old one):

```bash
cd mobile
EXPO_PUBLIC_API_URL=https://aauaiandrobotics.com/repositories/private/backendAdvanced-telegram-task-tracker \
  npx expo prebuild --platform android --clean
cd android
set -a; . ~/keys/lizen-release.properties; set +a
./gradlew assembleRelease -PreactNativeArchitectures=armeabi-v7a,arm64-v8a \
  -Pandroid.injected.signing.store.file="$storeFile" -Pandroid.injected.signing.store.password="$storePassword" \
  -Pandroid.injected.signing.key.alias="$keyAlias" -Pandroid.injected.signing.key.password="$keyPassword"
# → android/app/build/outputs/apk/release/app-release.apk
```

**With EAS** (`npx eas-cli@latest build --platform android --profile preview`) — note EAS signs with
its own key unless you upload `~/keys/lizen-release.jks` with `eas credentials`, and APKs signed
with different keys cannot update each other.

## Releasing an update

Bump `version` and `android.versionCode` in `app.json` (and in `android/app/build.gradle` if the
native project is already generated), build for phones (`-PreactNativeArchitectures=armeabi-v7a,arm64-v8a`),
then put the APK on the website. Keep **both** ARM types: cheaper phones such as the Tecno Spark 7 run
32-bit Android (`armeabi-v7a`) even on a 64-bit chip, and an `arm64-v8a`-only APK refuses to install
there ("not compatible"). Leave out `x86`/`x86_64` (emulators only) to keep the download small.

1. Copy it to `web/public/app/Lizen-<version>.apk` and delete the previous APK there.
2. Update `web/public/app/latest.json`: `version`, `apk`, `size`, `sha256` (`sha256sum`), `publishedAt`
   and `notes` (short Markdown).
3. Commit and push to `main`. Vercel deploys it.

The Download page and the app's update check both read `latest.json`, so the update shows up for both
of you as soon as the deploy finishes.

**Before releasing, test a widget on a real phone.** The release build shrinks the code with R8, and
the widgets depend on keep rules in `app.json` (`expo-build-properties` → `extraProguardRules`). If a
widget stays blank, `adb logcat` will show a WorkManager "Could not create" error.

## Developing

```bash
npm install
npx expo start          # needs a development build: npx eas-cli@latest build --profile development
npx tsc --noEmit        # typecheck
npx expo lint           # lint
npx expo-doctor         # dependency/config checks
```

## Layout

```
index.ts                 entry: Expo Router + the widget task handler
src/app/                 screens (Expo Router)
src/components/          UI pieces for the Board and shared building blocks
src/lib/                 API client, session/cache storage, app state, theme
src/widgets/             JS widget layouts, data loading, tap handling, refresh
modules/lizen-widgets/   the native My today and Everything widgets (Kotlin)
```
