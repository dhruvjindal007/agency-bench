# Agency Bench

A local agent desk that runs on your own PC. It needs no cloud API key.

- Pick a role from the roster. The roster has 63 roles in 18 teams. The role prompts come from [msitarzewski/agency-agents](https://github.com/msitarzewski/agency-agents).
- Send a task. The role answers as a live model or as an offline reply built from its role prompt.
- Save notes in local memory. The app recalls notes that fit the task.
- Run promptfoo evals for the reply logic.

Everything stays on this PC: the UI, the replies, the memory file, and the evals.

## Start it

You need Node.js 22 or newer.

```sh
npm install
npm start
```

Open <http://127.0.0.1:4310>. To use another port, set `PORT`.

The app stores chats and notes in `data/`. It creates the folder on the first save. This folder is not in git.

## Offline and live modes

The app checks for a local [Ollama](https://ollama.com) server at `http://127.0.0.1:11434` and for the model `llama3.1:8b`.

- **Live mode**: Ollama answers and the model is pulled. The role prompt and the recalled notes go to the model. Live replies end with `_Live reply from ..._`.
- **Offline mode**: Ollama is off or the model is missing. The reply comes from the steps in the role prompt that best match the task, plus the notes recalled from memory. Offline replies end with `_Offline reply: ..._`.

The status badge at the top shows the active mode. If Ollama fails during a live request, the app uses an offline reply and adds the error to it.

Set these variables to change the model or force offline mode:

| Variable | Default | Use |
| --- | --- | --- |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Address of the Ollama server |
| `OLLAMA_MODEL` | `llama3.1:8b` | Model name |
| `OLLAMA_TIMEOUT_MS` | `300000` | Wait time for one live reply |
| `AGENCY_OFFLINE` | not set | Set to `1` to turn off live replies |

### Memory recall

Notes live in `data/memory.json`. The app recalls notes in two ways:

1. **OpenViking** (optional): semantic search. Use this when an OpenViking server runs at `http://127.0.0.1:1933` and Ollama has the `nomic-embed-text` model. The code is in `scripts/start-viking.mjs` (`npm run viking`). OpenViking is not part of this repo. You must install it in `.venv-ov/` and add your own `.openviking/ov.conf`.
2. **Word match** (default): the app scores notes by shared words. It uses this when OpenViking is off, missing, or returns no strong match.

| Variable | Default | Use |
| --- | --- | --- |
| `OPENVIKING_URL` | `http://127.0.0.1:1933` | Address of the OpenViking server |
| `OPENVIKING_MIN_SCORE` | `0.8` | Lowest match score to keep a note |
| `OPENVIKING_DISABLE` | not set | Set to `1` to skip OpenViking |
| `OPENVIKING_TIMEOUT_MS` | `4000` | Wait time for one OpenViking call |

## Run the evals

The evals use promptfoo, installed by `npm install`. Each eval reads a role and a task. Then it checks the reply text.

```sh
npm run eval:offline
```

This runs 11 checks with no model and no key. It uses the offline reply code in `lib/offline.js`. It checks that the reply names the role, picks a step that fits the task, falls back to the role playbook when no words match, reports recalled notes in the right wording, and keeps the echoed task on one line.

```sh
npm run eval:live
```

This runs 4 checks against the local Ollama model. Ollama must run and the model must be pulled. It runs one check at a time because CPU replies are slow. To test another model, set `OLLAMA_MODEL` first.

The eval files are in `evals/`:

- `promptfooconfig.yaml` and `provider.mjs`: offline checks.
- `promptfooconfig.live.yaml` and `provider.live.mjs`: live checks.
- `assertions.cjs`: the shared check functions.

## Project layout

```
agents/src/   role prompt files (Markdown)
public/       UI: index.html, styles.css, app.js
lib/          agents, offline reply, live reply, memory store, OpenViking adapter
evals/        promptfoo configs, providers, assertions
scripts/      start OpenViking
server.js     HTTP server and API
data/         chats and notes (local, not in git)
```
