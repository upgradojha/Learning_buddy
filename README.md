# Phraseway

Personal English practice with authentic video, MongoDB phrase search, and optional paid speech processing. This is a working personal-use build. Read the limitations before deploying.

## Start locally

Use Node.js 24, npm and MongoDB 8. Start a local MongoDB server bound to loopback with persistent storage, or provide a dedicated Atlas database. For a local Docker installation you can use the following commands.

```sh
docker volume create phraseway-db
docker run -d --name phraseway-db -p 127.0.0.1:27017:27017 -v phraseway-db:/data/db mongo:8
npm ci
cp .env.example .env
npm run init
npm run media
npm run dev
```

Open http://localhost:3000. The media command is optional for YouTube playback. It downloads about 1.2 GB of independently licensed MIT OCW lecture files from the exact Internet Archive links published by MIT. It skips existing files. Use NODE_USE_ENV_PROXY=1 with Node 24 in environments requiring an HTTP proxy.

The default phrase “a little bit” produces 70 occurrences across 12 MIT lectures. Try “course information” or “in this case”. Search checks words in the captions, never titles. The video starts with a still until the first interaction. Use **Play MIT copy** if YouTube is unavailable. Use the left and right arrow keys to navigate, Space to play and R to repeat. Tap a timestamp for its sentence group. Tap a word to replay its source interval and select the word in the transcript header for details. The three-dot menu controls repeat, A–B and corrections. **Aa** changes text presentation. The logo opens daily practice. Register from the account icon before using providers or changing devices.

## MongoDB

Set MONGODB_URI in the server environment or private .env file. For Atlas, add a database user with readWrite on a dedicated database, use a restricted network access list for the app server, and use the Drivers connection string with the database name before the query string. URL-encode reserved characters in credentials. Never use a VITE_ variable for secrets. If the URI omits a database name, the app and session store both use `phraseway`. Run `npm run db:check` before starting the server to verify connectivity and read/write access. The check uses a temporary record in the processing cache and removes it. A URI change can select a different database. Back up and migrate any private records separately before switching.

`npm run init` runs the same idempotent setup as server startup. See server/db.ts for all collections and compound, unique, multikey and TTL indexes. The fallback uses a multikey term index and deterministic sequence validation across adjacent sentence groups. Set ATLAS_SEARCH=true only on Atlas with Search index management permissions. Setup creates the spoken token index. The app uses standard indexes while the Search index catches up. Related mode uses the small local expression table in server/db.ts. There are no embeddings or vector queries. Search cache entries are owner- and version-specific and expire after one hour. A client session also caches up to 30 searches.

## Source imports and rights

**Import video** accepts YouTube IDs or validated URLs. Fill in descriptive metadata, then optionally add permitted SRT, WebVTT or JSON. Word JSON must be an array of objects with text, s and e in absolute seconds, one word per entry, optionally speaker. Entries must be ordered and non-overlapping. Only provide word JSON when genuine word alignment exists. User-supplied material relies on the user's rights and accuracy confirmation. Caption groups preserve underlying cue intervals. They may contain several sentences. A phrase within a caption inherits its cue times. Changing a timestamp or sentence creates a private version and retains the original.

For new transcription, use an owned audio file aligned from time zero on a private project. Select an interval, the next few minutes or the full file. The browser decodes the file in memory and produces only the missing ranges as mono 16 kHz WAV chunks. Check the duration, coverage bar, estimate and limits before approving. Wait for uploading to finish before leaving the tab. MongoDB workers handle submitted chunks even after the tab closes. Re-select the same file and range to resume incomplete coverage. Do not change the recording behind a video ID. Coverage belongs to that source. The worker skips complete ranges and rejects partial conflicts.

The starter captions and stills come from [MIT 6.0001, Fall 2016](https://ocw.mit.edu/courses/6-0001-introduction-to-computer-science-and-programming-in-python-fall-2016/), Ana Bell, Eric Grimson and MIT OpenCourseWare. [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) applies to the permitted material and derivatives. See seed/videos.json for per-video source, caption and media URLs. Stills are extracted frames. Search groups captions, preserving cue times. Respect exclusions for third-party material. Before commercial use, remove the MIT data and posters, disable SEED_MIT, and use a clean database and appropriately licensed content. CMUdict via cmu-pronouncing-dictionary provides US pronunciation data. Its license is included with the package.

## API setup and cost controls

- Enable [YouTube Data API v3](https://developers.google.com/youtube/v3/getting-started) and restrict YOUTUBE_API_KEY to that service. Filters → Expand discovery offers indexed search, limited search or an explicitly requested larger candidate set. Each discovery uses one search page. Check quota in Google Cloud. Candidates appear in Processing, separate from spoken matches. The player uses the official IFrame API without the discovery key.
- Obtain GEMINI_API_KEY through a supported project. Check access to [Gemini Transcribe](https://ai.google.dev/gemini-api/docs/transcribe) and your configured explanation model in AI Studio. No automatic paid probe runs. Transcription uses the Interactions endpoint with inline WAV, verbatim mode and word annotations. Explanations use generateContent with only the selected text and one local group. Change MODEL_REVISION whenever backend behavior changes.
- Read [Google billing rules](https://ai.google.dev/gemini-api/docs/billing#cloud-credits). Do not assume Google Cloud Welcome credit covers AI Studio. Check project pricing and set USD_PER_MINUTE and EXPLANATION_RESERVE. The defaults are illustrative estimates. MAX_DAILY_USD and MAX_MONTHLY_USD are hard ceilings on *estimated* Gemini submissions per user at the server. Both default to zero. Account limits under Settings → Usage & budgets must also be positive. The lower cap applies. Provider bills, timeouts, token mix and quota costs may differ. Configure provider-side restrictions and billing alerts separately.
- Processing jobs have deterministic identifiers and atomic claims. Successful results and pending audio expire after approximately 24 hours. Success removes queued audio immediately. Failed or paused audio may be deleted in Processing. Local recordings disappear on deletion or closing the panel. Do not upload sensitive material without reviewing Google's retention terms. A failed call consumes its estimated reservation. Only HTTP 429 and 5xx automatically retry. A restart pauses uncertain submissions for inspection.
- Settings → Processing shows results including shadowing comparisons. Transcription similarity does not assess phonemes. Local dictionary, alignment, exercises, search, playback and FSRS scheduling use no provider key.

## Deployment

Use a single always-running process with a persistent MongoDB instance. Run npm ci and npm run build, then NODE_ENV=production npm start behind HTTPS. The included Dockerfile builds the same service. Supply a long random SESSION_SECRET, MONGODB_URI, PORT and the actual trusted PROXY_HOPS count. For example, generate a secret using openssl rand -hex 48. Mount the media directory read-only at /app/media for the optional MIT fallback. Do not expose MongoDB publicly. Serve the app and API from one origin. Preserve the Referer header for YouTube. Browser microphone access and PWA installation require HTTPS or localhost.

Provision the personal account before exposing the endpoint. Set PROVIDER_EMAIL to that registered address and REGISTRATION_CLOSED=true, then restart. Production provider requests require the configured address. There is no email verification, so keep initial enrollment private. Use encrypted database volumes, restricted backups and a trusted private ingress. Never expose the development server as a public deployment.

To generate mobile assets run npm run build followed by MOBILE_ORIGIN=https://your-private-host.example npx cap sync. Use a trusted HTTPS origin hosting this same app for the current same-origin API design. Android and iOS projects include microphone permission declarations. Open them with npx cap open android or npx cap open ios and configure signing. The shells are generated and have not been compiled, device-tested or submitted to stores.

## Verification and current limits

- npm test runs Vitest, including a temporary loopback MongoDB database for worker tests. The fake HTTP transport in the tests never contacts Gemini.
- npm run e2e expects a fresh local development instance with MIT media and open registration. It uses Chromium at /usr/bin/chromium, overridable with CHROME. BASE_URL controls the target. Use a test database because tests create sessions and practice records. The suite tests real MIT playback and a separate controlled YouTube adapter. A real YouTube embed may be blocked by network policy, privacy extensions, region or uploader settings.
- The current library is one academic course. There is no general YouTube transcript crawler, automatic authorized-caption lookup or semantic vector expansion. Discovery cannot establish what was said. Advanced speaker annotations, UK phonetics, nuanced comprehension grading and silence-aware overlapping audio alignment remain incomplete. Audio chunks are adjacent and independent. Boundary words can be lost. Only captions and word annotations actually supplied are used.
- Browser decoding may be memory-heavy on mobile. Processing uses one concurrent job per owner and a single dispatcher. It does not support horizontally scaled workers. Do not deploy multiple replicas. The spending estimate is not an invoice. Server-side queued audio is in private, size-limited job documents. Move it to encrypted object storage before multi-user deployment. Provider model availability and end-to-end Gemini transcription require live validation.
- Daily practice surfaces due cards and prior mistakes with an adjustable time target. This is not a timed lesson planner. FSRS ratings and preferences can queue offline after a connected visit. Open the library once while connected so the lazy module is cached. Reconnect to sync. Concurrent preference edits use last write wins. Review submissions check due dates. Video and full transcript search require connectivity. The service worker excludes APIs and media.
- Personal accounts use bcrypt and Mongo-backed sessions. Public launch still needs verified enrollment, account recovery, content rights review, retention controls, auditing and load tests. The dashboard is per-account. It does not include external provider activity.

## Private Cloud Run deployment

Open [standalone Google Cloud Shell](https://shell.cloud.google.com/?show=terminal&project=dsa-learning-dashboard) with the account that administers the project. Upload Phraseway-Cloud.zip using the terminal menu and run the following.

```bash
unzip -oq Phraseway-Cloud.zip && bash Phraseway/deploy/google-cloud.sh
```

The script uses the active Google account, project dsa-learning-dashboard and Mumbai (asia-south1). Override PROJECT_ID, REGION or PROVIDER_EMAIL if needed. Check the active account and billing before confirming. At the hidden prompts supply your MongoDB Atlas Drivers URI with read/write access to the phraseway database and optionally a restricted YouTube API key. Never put credentials in the ZIP or shell command history. The script creates dedicated build and runtime accounts, grants the builder the Cloud Run Builder role and grants the runtime identity read access only to the selected application secrets. It creates a private Cloud Run service with IAM invoker checks enabled and Gemini spending disabled. It seeds the MIT corpus without migrating local guest sessions or personal data. The script tests access, search and session persistence when an identity token is available.

For personal Gmail projects without a Google organization, open the printed Cloud Run Security link. Under Require authentication select Identity-Aware Proxy, follow Google's one-time OAuth branding and consent setup, authorize the IAP service agent as Cloud Run Invoker when prompted, and grant only your Google account IAP-secured Web App User for this service. Do not grant allUsers. A 403 before this step can be expected. See [Google's setup guide](https://cloud.google.com/run/docs/securing/identity-aware-proxy-cloud-run). The separate Phraseway account stores your learning history. Register the same email inside the private service for discovery.

The service can scale to zero. It uses instance-based CPU billing while an instance is alive, including idle time, so the worker can process queued jobs between requests. Pending work may wait for another visit after scale-down. The single-instance setting limits resource use and is not a hard billing cap. Google may bill for compute, builds, network traffic, secrets and stored artifacts after credits expire or for ineligible usage. Check billing alerts, credit expiration and old image and secret versions. MongoDB Atlas is separately billed. The script leaves Atlas network rules unchanged. Standard Cloud Run outbound IPs can change. A dedicated static egress configuration has additional costs.

### Private Android deployment

Use the [Android Studio project in mobile](mobile/README.md) for the live IAP deployment. It uses a Custom Tab for Google sign-in. The Capacitor project above remains separate.

The player opens the YouTube privacy-enhanced iframe at the selected timestamp immediately. Transcript sync needs the YouTube IFrame API. When unavailable, the embedded controls remain accessible. Try standard YouTube switches to the regular embed. Play MIT copy uses the separate licensed lecture where available.
