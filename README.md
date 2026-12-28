# ClinPath Clinical Reasoning Practice Demo

A fictional Cardiology history-taking tutor using HTML, CSS, browser JavaScript, Node.js, and Ollama/MedGemma.

## Start the demo

1. Install Node.js 20 or newer if it is not already installed.
2. Open PowerShell in the `clinpath-demo` folder.
3. Run `npm install` (or `npm.cmd install` if PowerShell script execution is restricted).
4. Run `node server.js`.
5. Open the URL printed in the terminal (normally `http://localhost:3000`). If that port is already occupied, the server tries the next available port and prints its URL.

Ollama must be running with a compatible local model for the patient interview and consultation review.

## Connect MedGemma for patient dialogue and feedback

Start Ollama and make sure a MedGemma model is installed. The app checks Ollama at `http://localhost:11434` and uses `medgemma:latest` by default. You can choose another local Ollama model with `OLLAMA_MODEL`:

```powershell
$env:OLLAMA_MODEL = "medgemma:latest"
node server.js
```

The dataset case is selected locally by the Node server. MedGemma is used for simulated patient replies and the case review.

ClinPath warms MedGemma when it starts and keeps the model loaded between requests. A short startup check tests inference before the first model-generated reply. If the automatic runtime fails that check, ClinPath retries on the CPU. Set `OLLAMA_NUM_GPU=0` to use the CPU immediately, or set `OLLAMA_TIMEOUT_SCALE` to adjust how long ClinPath waits for generation (default `5`).

## Run on a hosted server

On a Linux server with Docker and the Compose plugin, copy this project to the server and run:

```sh
docker compose up --build -d
docker compose logs model clinpath
curl --fail http://127.0.0.1:3000/api/status
```

The first startup downloads MedGemma into a persistent Docker volume. The app listens on the server's loopback interface. Ollama is reachable only on the internal Docker network. The Cardiology workbook and case details stay in the backend image.

To share the app, point a hostname at the server and configure an HTTPS reverse proxy such as [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy). An example Caddyfile for a proxy running on the same server is:

```caddyfile
clinpath.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Replace the example hostname with yours. Publish the HTTPS address after checking that the status endpoint reports AI online and that you can start a case, ask a question, and submit it from another device. CPU-only inference can take longer than local GPU inference. The hosted configuration gives generation more time through `OLLAMA_TIMEOUT_SCALE`, which you can set in a Compose `.env` file along with `OLLAMA_MODEL`.

## Draft case use and review status

Complete cases can be used for prototype practice without waiting for educator approval. The app keeps the case's actual `Review Status`, reviewer, and reviewer qualification visible; it never changes a draft to approved or implies that an unreviewed case has been reviewed. Availability is shown by difficulty. Rows missing required patient, answer-key, source-title, source-link, or review-status fields remain unavailable. Missing source dates are shown as missing and flagged for follow-up rather than invented or used to block prototype practice.

The Cardiology workbook provides case eligibility, answer keys, source information and review status. `cardiology-case-details.json` supplies the matching structured history, clinical exam, case-specific investigations and accepted diagnoses. A workbook row also needs a matching structured case to be selectable. The additions, including simulated lab values and intervals, are fictional teaching data and are still drafts. Do not use unreviewed cases to establish learner competence or guide real patient care.

Each of the 26 active cases has a shared row on **Case Dataset** for the diagnosis, difficulty and answer key. **Patient Variants** lists the original patient as A and the second fictional patient as B, with their opening, history, vitals, review status and source reference. The JSON record supplies shared starter questions, accepted diagnoses and investigation findings. A variant can have its own findings and feedback criteria, as in `CARD-001`. ClinPath selects one patient per interview and uses that variant for the review. The browser remembers the last patient for each case so a repeat encounter uses a different variant. Availability counts each case once.

## Agent workflow

1. The learner chooses a support level. The server reads the Cardiology workbook and selects one complete case at that level. It shuffles the available cases and serves each once before starting a new cycle. Draft cases are available for prototype practice and are labeled with their actual review status.
2. The workbook supplies the opening statement and vitals for the selected patient. The starter questions come from the structured case, so the interview can begin while MedGemma warms. The answer key stays server-side.
3. After each learner message, a bounded planner chooses one allowed action. The server validates the action and any fact keys, then runs an allowlisted tool such as revealing up to two relevant patient facts, presenting an explicitly requested hint, asking for clarification, prompting a summary, or requesting a provisional assessment.
4. Patient replies use the selected case's history. The **Exam and investigations** panel shows only findings documented for that case. For cases with serial troponin, review the initial sample before requesting the repeat sample. Collection times are simulated and do not require a real-time wait.
5. The interview allows at most 30 learner turns, 30 minutes, and three agent steps per turn. The learner can still submit an assessment after the interview ends.
6. After submission, feedback covers seven separate areas with a 0–4 rubric and a `Not enough evidence` option. The review checks the submitted diagnosis against the case label and accepted synonyms, and considers which investigations the learner requested. Examples must be verifiable against the learner's transcript or notes. Hint use alone is not penalized. The review displays the case's source and its actual review status, including when it remains a draft.

The browser never receives the full workbook or answer key before evaluation. The interview shows the case ID and review status. The feedback shows the source title, calendar date, reviewer when recorded, and source link.

Run `npm test` to check all 26 cases through the local API with simulated model replies, and `npm run lint` to run ESLint. The tests exercise case rotation, exam and investigation requests, the diagnosis checks, and submission after the interview timer expires.

## What the demo includes

- Cardiology cases drawn from the bundled workbook.
- Beginner, Intermediate, and Advanced modes with different in-session support.
- Agent-directed, dataset-grounded patient simulation using local MedGemma.
- An editable observation notebook and final diagnosis/reasoning submission.
- Post-case feedback across history, observations, reasoning, alternatives, diagnosis, communication, and independence.
- A local progress dashboard, assistance tracking, and optional next-step recommendations.
- Browser local storage for the learner's notes and demo progress.

## Important demo limits

This is an educational simulator for fictional cases, not a tool for diagnosing or treating real people. MedGemma can still produce inaccurate dialogue or feedback; educator review is required before cases are used for teaching. Do not enter real patient information. If a message describes a real urgent situation, the tutor directs the learner to professional or emergency care.
