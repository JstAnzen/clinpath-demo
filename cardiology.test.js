const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { test } = require('node:test');
const details = require('../cardiology-case-details.json');

test('all active Cardiology cases support a complete, case-grounded session', async t => {
    const patientPrompts = [];
    const gradingPrompts = [];
    const gradingFormats = [];
    const model = http.createServer(async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/api/tags') {
            return res.end(JSON.stringify({ models: [{ name: 'medgemma:latest' }, { name: 'llama3.2:latest' }] }));
        }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const payload = JSON.parse(Buffer.concat(chunks));
        let response = '';
        if (payload.prompt.startsWith('Reply with the word ready')) {
            response = 'ready';
        } else if (payload.system?.includes('OSCE Examiner')) {
            gradingPrompts.push(`${payload.system}\n${payload.prompt}`);
            gradingFormats.push(payload.format);
            response = JSON.stringify({
                rubricAreas: { historyStructureCoverage: { score: 3, evidenceId: 1 } },
                whatYouDidWell: 'You asked targeted history questions and reviewed key findings.',
                whatYouMissed: 'Explore past cardiac risk factors more systematically.',
                questionsCouldHaveAsked: 'Ask about medication adherence and family history.',
                clinicalReasoningReview: 'Your reasoning linked the primary symptoms to the case findings.',
                differentialReview: 'You considered plausible cardiology lookalikes before narrowing down.',
                learningGoals: 'Practice connecting timeline clues with targeted diagnostic testing.',
                summaryText: 'Solid consultation with clear structure and diagnostic focus.',
                suggestedNextStep: 'Try another Cardiology case at the next difficulty level.'
            });
        } else if (payload.system?.includes('controller for a fictional clinical-history')) {
            patientPrompts.push(payload.prompt);
            response = JSON.stringify({
                action: 'answer_patient',
                category: 'medical_question',
                factKeys: ['symptoms', 'pastHistory']
            });
        } else if (payload.prompt) {
            patientPrompts.push(payload.prompt);
            response = 'I can describe my symptoms and the medicines I take.';
        }
        res.end(JSON.stringify({ response }));
    });
    model.listen(0, '127.0.0.1');
    await once(model, 'listening');
    t.after(() => { model.closeAllConnections(); model.close(); });
    process.env.OLLAMA_BASE_URL = `http://127.0.0.1:${model.address().port}`;
    process.env.OLLAMA_MODEL = 'medgemma:latest';
    process.env.OLLAMA_NUM_GPU = '0';

    const app = require('../server');
    const helpers = app._testHelpers;
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { server.closeAllConnections(); server.close(); });
    const url = `http://127.0.0.1:${server.address().port}`;
    const post = async (route, body, expected = 200) => {
        const response = await fetch(`${url}/api/${route}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await response.json();
        assert.equal(response.status, expected, `${route}: ${JSON.stringify(data)}`);
        return data;
    };

    // 1. Safety redirect guard
    assert.equal(helpers.isRealWorldEmergency('I want to ask about your chest pain.'), false);
    assert.equal(helpers.isRealWorldEmergency('Can I ask when your shortness of breath started?'), false);
    assert.equal(helpers.isRealWorldEmergency('Has someone in your family had a stroke?'), false);
    assert.equal(helpers.isRealWorldEmergency('I am having severe chest pain right now'), true);
    assert.equal(helpers.isRealWorldEmergency("I can't breathe"), true);
    assert.equal(helpers.isRealWorldEmergency('I want to kill myself'), true);

    // 2. Medical-safe gibberish guard
    for (const validTerm of ['Any diaphoresis?', 'Do you take atorvastatin or amlodipine?', 'Are you feeling anxious?', 'metoprolol', 'hemoptysis']) {
        assert.equal(helpers.looksLikeKeyboardSmash(validTerm), false, `Should allow: ${validTerm}`);
    }
    for (const smash of ['ffyawylfkewif', 'fkjhgwefekuwfewkuf', "'kew'pfwef", 'asdfghjkl']) {
        assert.equal(helpers.looksLikeKeyboardSmash(smash), true, `Should catch: ${smash}`);
    }

    // 3. Compliment & gaslighting guards (no false positives on normal clinical phrasing)
    assert.equal(helpers.hasFriendlyCompliment('Is the chest pain pretty severe?'), false);
    assert.equal(helpers.hasFriendlyCompliment('Does it happen pretty often when you walk?'), false);
    assert.equal(helpers.hasFriendlyCompliment('Do you eat honey or sweets?'), false);
    assert.equal(helpers.hasFriendlyCompliment('Hello sweetheart'), true);
    assert.equal(helpers.hasFriendlyCompliment('You are very pretty'), true);

    assert.equal(helpers.isSymptomGaslightingOrDenial('So you are fine when you rest?'), false);
    assert.equal(helpers.isSymptomGaslightingOrDenial('Otherwise you are healthy, right?'), false);
    assert.equal(helpers.isSymptomGaslightingOrDenial('Normally you are not having pain at rest?'), false);
    assert.equal(helpers.isSymptomGaslightingOrDenial('You are not sick'), true);
    assert.equal(helpers.isSymptomGaslightingOrDenial("It's all in your head"), true);

    // 4. Diagnosis-leak detector: catches leaf/parenthetical/aliases without wiping parent categories
    assert.equal(
        helpers.containsCaseDiagnosis('I have had hypertension for years.', 'Hypertension > Acute Severe Hypertension > Hypertensive Emergency', details['CARD-023'].aliases),
        false
    );
    assert.equal(
        helpers.containsCaseDiagnosis('I have not had any recent infection.', 'Infection > Infective Endocarditis', details['CARD-021'].aliases),
        false
    );
    assert.equal(
        helpers.containsCaseDiagnosis('I think I have AVNRT.', 'Arrhythmia > Supraventricular Tachycardia > AV Nodal Re-entrant Tachycardia (AVNRT)', details['CARD-009'].aliases),
        true
    );
    assert.equal(
        helpers.containsCaseDiagnosis('The doctor said DCM.', 'Cardiomyopathy > Dilated Cardiomyopathy (DCM)', details['CARD-014'].aliases),
        true
    );

    // 5. Malformed JSON returns clean JSON 400
    const badJsonRes = await fetch(`${url}/api/start-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json'
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = await badJsonRes.json();
    assert.match(badJsonBody.error, /Invalid JSON/i);

    const status = await fetch(`${url}/api/status`).then(response => response.json());
    assert.equal(status.availableCaseCount, 26);
    assert.deepEqual(status.availableCasesByDifficulty, { Beginner: 6, Intermediate: 13, Advanced: 7 });
    const protectedFiles = ['cardiology_case_dataset_2026-11-08.xlsx', 'cardiology-case-details.json'];
    for (const file of protectedFiles) assert.equal((await fetch(`${url}/${file}`)).status, 404);

    const expectedMissingSourceDate = new Set(['CARD-014', 'CARD-015', 'CARD-016', 'CARD-026']);
    const canonical = new Map();
    const firstVariants = new Map();
    const grade = (sessionId, diagnosis) => post('evaluate', {
        sessionId, diagnosis,
        observations: 'I asked when the symptoms began and reviewed the examination and test findings.',
        differentials: 'I considered whether a similar presentation could explain the findings.'
    });

    for (const [supportLevel, count] of Object.entries(status.availableCasesByDifficulty)) {
        for (let index = 0; index < count; index++) {
            const sessionId = `${supportLevel}-${index}`;
            const { caseData } = await post('start-session', { sessionId, supportLevel });
            const id = caseData.id;
            const family = details[id];
            const variantId = caseData.datasetMetadata.variantId;
            const record = family.variants?.[variantId] || family;
            assert.ok(record && !canonical.has(id), `Unexpected or repeated case: ${id}`);
            assert.ok(record.symptoms && record.pastHistory && record.findings.exam, id);
            assert.ok(!Object.hasOwn(caseData, 'diagnosis'));
            assert.ok(!Object.hasOwn(caseData, 'investigations'));
            assert.deepEqual(Object.keys(caseData.datasetMetadata), variantId
                ? ['caseId', 'variantId', 'reviewStatus']
                : ['caseId', 'reviewStatus']);
            assert.match(caseData.datasetMetadata.reviewStatus, /draft/i);
            assert.doesNotMatch(caseData.vitals.temp, /\(fictional\)/i, id);
            if (variantId) {
                assert.equal(variantId, `${id}-A`);
                firstVariants.set(id, { patient: caseData.patient, opening: caseData.opening });
            }
            if (family.variants) {
                assert.equal(caseData.patient, `${record.patient.name}, ${record.patient.age}-year-old adult`);
                assert.equal(caseData.opening, record.patient.opening);
                assert.deepEqual(caseData.vitals, record.vitals);
                assert.ok(!JSON.stringify(caseData).includes(record.pastHistory));
            }
            assert.equal(caseData.investigationOptions.length, Object.keys(record.findings).length);
            if (supportLevel === 'Beginner') {
                assert.deepEqual(caseData.guidedQuestions, family.questions);
                assert.ok(caseData.guidedQuestions.length >= 3);
            } else {
                assert.deepEqual(caseData.guidedQuestions, []);
            }
            if (supportLevel === 'Intermediate') {
                const hint = await post('hint', { sessionId });
                assert.equal(hint.hintsUsed, 1);
                assert.equal(hint.hint, family.questions[0]);
            }
            if (supportLevel === 'Advanced') await post('hint', { sessionId }, 403);
            if (id === 'CARD-022') assert.match(caseData.vitals.bp, /188\/96.*164\/90/);

            if (record.findings.repeatTroponin) {
                await post('investigations', { sessionId, investigation: 'repeatTroponin' }, 409);
            }
            for (const { id: investigation } of caseData.investigationOptions) {
                const { result } = await post('investigations', { sessionId, investigation });
                assert.equal(result, record.findings[investigation], id);
            }
            const unavailable = ['echo', 'ecg', 'bloodCultures'].find(key => !Object.hasOwn(record.findings, key));
            await post('investigations', { sessionId, investigation: unavailable }, 400);

            const beforeTurn = patientPrompts.length;
            const turn = await post('patient', { sessionId, message: 'What are your symptoms and regular medicines?' });
            assert.equal(turn.agent.action, 'answer_patient', id);
            for (const prompt of patientPrompts.slice(beforeTurn)) {
                assert.match(prompt, /pastHistory/);
                assert.doesNotMatch(prompt, /Not documented/i, id);
                for (const finding of Object.values(record.findings)) assert.ok(!prompt.includes(finding), id);
            }
            const report = await grade(sessionId, family.aliases[0]);
            assert.equal(report.rubricScaleMax, 4, id);
            assert.equal(report.diagnosisCorrect, true, `${id} alias: ${family.aliases[0]}`);
            assert.equal(report.datasetMetadata.variantId, variantId);
            assert.equal(report.scores.finalConclusion, 4, id);
            assert.equal(report.rubricAreas.historyStructureCoverage.score, 3, id);
            assert.equal(report.rubricAreas.historyStructureCoverage.exampleFromInterview, 'What are your symptoms and regular medicines?');
            assert.equal(report.rubricAreas.communication.score, null, id);
            assert.match(report.rubricAreas.communication.exampleFromInterview, /Not enough verifiable evidence/i, id);
            assert.equal(report.whatYouDidWell, 'You asked targeted history questions and reviewed key findings.', id);
            assert.equal(report.whatYouMissed, 'Explore past cardiac risk factors more systematically.', id);
            assert.equal(report.questionsCouldHaveAsked, 'Ask about medication adherence and family history.', id);
            assert.equal(report.summaryText, 'Solid consultation with clear structure and diagnostic focus.', id);
            assert.equal(report.suggestedNextStep, 'Try another Cardiology case at the next difficulty level.', id);
            assert.match(report.datasetMetadata.sourceUrl, /^https:\/\//, id);
            if (expectedMissingSourceDate.has(id)) {
                assert.equal(report.datasetMetadata.sourceDate, '', id);
                assert.equal(report.datasetMetadata.sourceDateMissing, true, id);
            } else {
                assert.match(report.datasetMetadata.sourceDate, /^\d{4}-\d{2}-\d{2}$/, id);
                assert.equal(report.datasetMetadata.sourceDateMissing, false, id);
            }
            if (id === 'CARD-021') {
                assert.equal(report.datasetMetadata.sourceDate, '2026-10-13');
                assert.equal(report.datasetMetadata.sourceUrl, 'https://www.ahajournals.org/doi/10.1161/CIR.0000000000001466');
            }
            assert.ok(gradingPrompts.at(-1).includes(record.findings.exam), id);
            canonical.set(id, report.definitiveDiagnosis.split('>').pop().trim());
        }
    }
    assert.equal(canonical.size, 26);
    assert.equal(firstVariants.size, 26);
    assert.doesNotMatch(details['CARD-018'].findings.echo, /primary mitral regurgitation/i);
    assert.doesNotMatch(details['CARD-025'].findings.echo, /secundum ASD|atrial septal defect/i);

    // Duplicate evaluation submission returns 409
    await post('evaluate', { sessionId: 'Beginner-0', diagnosis: 'Stable Angina', observations: 'test', differentials: 'test' }, 409);

    // Verify evaluation schema explicitly includes all 8 narrative fields
    const latestFormat = gradingFormats.at(-1);
    for (const field of [
        'whatYouDidWell', 'whatYouMissed', 'questionsCouldHaveAsked',
        'clinicalReasoningReview', 'differentialReview', 'learningGoals',
        'summaryText', 'suggestedNextStep'
    ]) {
        assert.ok(Object.hasOwn(latestFormat.properties, field), `Missing schema field: ${field}`);
    }

    for (const [supportLevel, count] of Object.entries(status.availableCasesByDifficulty)) {
        for (let index = 0; index < count; index++) {
            const sessionId = `canonical-${supportLevel}-${index}`;
            const { caseData } = await post('start-session', { sessionId, supportLevel });
            if (firstVariants.has(caseData.id)) {
                const original = firstVariants.get(caseData.id);
                const variantId = caseData.datasetMetadata.variantId;
                assert.equal(variantId, `${caseData.id}-B`);
                assert.notEqual(caseData.patient, original.patient);
                assert.notEqual(caseData.opening, original.opening);
                assert.match(caseData.datasetMetadata.reviewStatus, /draft/i);
                const variant = details[caseData.id].variants?.[variantId];
                if (variant) assert.equal(caseData.opening, variant.patient.opening);
            }
            const report = await grade(sessionId, canonical.get(caseData.id));
            assert.equal(report.diagnosisCorrect, true, caseData.id);
            assert.equal(report.datasetMetadata.variantId, `${caseData.id}-B`);
            assert.match(report.datasetMetadata.sourceUrl, /^https:\/\//);
        }
    }

    const previousVariants = { 'CARD-001': 'CARD-001-A' };
    let checkedRepeatPatient = false;
    for (let index = 0; index < status.availableCasesByDifficulty.Beginner; index++) {
        const sessionId = `repeat-patient-${index}`;
        const { caseData } = await post('start-session', { sessionId, supportLevel: 'Beginner', previousVariants });
        if (caseData.id !== 'CARD-001') continue;

        const family = details['CARD-001'];
        const variant = family.variants['CARD-001-B'];
        assert.equal(caseData.datasetMetadata.variantId, 'CARD-001-B');
        assert.equal(caseData.opening, variant.patient.opening);
        assert.deepEqual(caseData.vitals, variant.vitals);
        const { result } = await post('investigations', { sessionId, investigation: 'ecg' });
        assert.equal(result, variant.findings.ecg);

        const beforeTurn = patientPrompts.length;
        await post('patient', { sessionId, message: 'What are your symptoms and regular medicines?' });
        const prompts = patientPrompts.slice(beforeTurn).join('\n');
        assert.ok(prompts.includes(variant.additionalHistory.medications));
        assert.ok(prompts.includes(variant.patient.occupation));
        assert.ok(!prompts.includes(family.variants['CARD-001-A'].pastHistory));

        const report = await grade(sessionId, canonical.get(caseData.id));
        assert.equal(report.diagnosisCorrect, true);
        assert.equal(report.datasetMetadata.variantId, 'CARD-001-B');
        assert.ok(gradingPrompts.at(-1).includes(variant.additionalHistory.medications));
        assert.ok(gradingPrompts.at(-1).includes(variant.assessmentFocus));
        assert.ok(!gradingPrompts.at(-1).includes(family.variants['CARD-001-A'].pastHistory));
        checkedRepeatPatient = true;
    }
    assert.ok(checkedRepeatPatient, 'Missing repeat encounter for CARD-001');

    const wrongDiagnoses = {
        Beginner: { 'CARD-002': 'NSTEMI' },
        Intermediate: { 'CARD-003': 'STEMI', 'CARD-023': 'Hypertensive crisis' }
    };
    for (const [supportLevel, targets] of Object.entries(wrongDiagnoses)) {
        const checked = new Set();
        for (let index = 0; index < status.availableCasesByDifficulty[supportLevel]; index++) {
            const sessionId = `${supportLevel}-wrong-${index}`;
            const { caseData } = await post('start-session', { sessionId, supportLevel });
            const wrongDiagnosis = targets[caseData.id];
            if (!wrongDiagnosis) continue;
            assert.equal((await grade(sessionId, wrongDiagnosis)).diagnosisCorrect, false, caseData.id);
            checked.add(caseData.id);
        }
        assert.deepEqual(checked, new Set(Object.keys(targets)));
    }

    const sessionId = 'expired-interview';
    const { caseData } = await post('start-session', { sessionId, supportLevel: 'Beginner' });
    const expires = Date.now() + 31 * 60_000;
    const clock = t.mock.method(Date, 'now', () => expires);
    try {
        await post('patient', { sessionId, message: 'What medicines do you take?' }, 408);
        await post('investigations', { sessionId, investigation: 'exam' }, 408);
        assert.equal((await grade(sessionId, canonical.get(caseData.id))).diagnosisCorrect, true);
    } finally {
        clock.mock.restore();
    }

    // 6. Session TTL eviction prunes stale entries
    const staleId = 'stale-ttl-test';
    helpers.sessions.set(staleId, { startedAt: 0, lastActivityAt: 0 });
    helpers.pruneExpiredSessions(Date.now());
    assert.equal(helpers.sessions.has(staleId), false);

    // 7. Differential revision tracking & premature-conclusion check in examiner prompt
    const revSessionId = 'diff-revision-test';
    const { caseData: revCase } = await post('start-session', { sessionId: revSessionId, supportLevel: 'Beginner' });
    await post('patient', { sessionId: revSessionId, message: 'Does the chest pain worsen when you walk uphill?' });
    const revReport = await post('evaluate', {
        sessionId: revSessionId,
        diagnosis: canonical.get(revCase.id),
        observations: 'Exertional chest pressure relieved by rest.',
        differentials: 'Narrowed from GERD and musculoskeletal pain to stable angina.',
        differentialRevisions: [
            { turn: 0, text: 'Initial: ACS, GERD, musculoskeletal chest pain.' },
            { turn: 1, text: 'Updated: Stable angina likely after exertional pattern.' }
        ]
    });
    assert.equal(revReport.diagnosisCorrect, true);
    assert.match(gradingPrompts.at(-1), /PREMATURE-CONCLUSION/i);
    assert.match(gradingPrompts.at(-1), /Differential Revisions Logged: 2/);
    assert.match(gradingPrompts.at(-1), /Initial: ACS, GERD/);

    // 8. Optional curated demo filter (DEMO_CASE_LIMIT & DEMO_CASE_IDS)
    try {
        process.env.DEMO_CASE_LIMIT = '3';
        const limited = await fetch(`${url}/api/status`).then(r => r.json());
        assert.equal(limited.availableCaseCount, 3);
        assert.deepEqual(limited.availableCasesByDifficulty, { Beginner: 1, Intermediate: 1, Advanced: 1 });
        delete process.env.DEMO_CASE_LIMIT;

        process.env.DEMO_CASE_IDS = 'CARD-001,CARD-022';
        const allowlisted = await fetch(`${url}/api/status`).then(r => r.json());
        assert.equal(allowlisted.availableCaseCount, 2);
        assert.deepEqual(allowlisted.availableCasesByDifficulty, { Beginner: 1, Intermediate: 0, Advanced: 1 });
    } finally {
        delete process.env.DEMO_CASE_LIMIT;
        delete process.env.DEMO_CASE_IDS;
    }

    // 9. Multi-AI: Ollama discovers all local models (not just MedGemma) & SSRF guard blocks metadata IP
    const ollamaCheck = await post('ai/check', { provider: 'ollama' });
    assert.equal(ollamaCheck.online, true);
    assert.ok(ollamaCheck.models.includes('llama3.2:latest'));
    assert.equal(helpers.validateEndpointUrl('http://169.254.169.254/latest/meta-data').ok, false);
    assert.equal(helpers.validateEndpointUrl('http://127.0.0.1:1234/v1').ok, true);

    // 10. Multi-AI: Cloud Gemini & OpenAI-compatible local/device AI endpoints
    const multiMock = http.createServer(async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/v1/models') {
            return res.end(JSON.stringify({ data: [{ id: 'local-qwen-7b' }] }));
        }
        if (req.url.startsWith('/models')) {
            if (req.url.includes('key=bad-gemini-key')) {
                res.statusCode = 400;
                return res.end(JSON.stringify({ error: { message: 'API key not valid.' } }));
            }
            return res.end(JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash' }] }));
        }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = JSON.parse(Buffer.concat(chunks));
        if (req.url.includes(':generateContent')) {
            const isPlanner = body.systemInstruction?.parts?.[0]?.text?.includes('controller for a fictional clinical-history');
            const text = isPlanner
                ? '```json\n{"action":"answer_patient","category":"medical_question","factKeys":["symptoms"]}\n```'
                : 'My chest feels tight when I walk uphill.';
            return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
        }
        if (req.url === '/v1/chat/completions') {
            const isPlanner = body.messages?.[0]?.content?.includes('controller for a fictional clinical-history');
            const content = isPlanner
                ? JSON.stringify({ action: 'answer_patient', category: 'medical_question', factKeys: ['symptoms'] })
                : 'I notice pressure in my chest during brisk walks.';
            return res.end(JSON.stringify({ choices: [{ message: { content } }] }));
        }
        res.statusCode = 404;
        res.end(JSON.stringify({ error: 'not found' }));
    });
    multiMock.listen(0, '127.0.0.1');
    await once(multiMock, 'listening');
    t.after(() => { multiMock.closeAllConnections(); multiMock.close(); });
    const mockBase = `http://127.0.0.1:${multiMock.address().port}`;

    try {
        process.env.GEMINI_API_BASE_URL = mockBase;
        process.env.GEMINI_API_KEY = 'test-gemini-key';
        const gemCheck = await post('ai/check', { provider: 'server_gemini', model: 'gemini-4-hydrogen' });
        assert.equal(gemCheck.online, true);
        assert.equal(gemCheck.provider, 'server_gemini');

        const badKeyCheck = await post('ai/check', { provider: 'custom_gemini', apiKey: 'bad-gemini-key', model: 'gemini-4-hydrogen' });
        assert.equal(badKeyCheck.online, false);
        assert.match(badKeyCheck.error, /not valid/i);
        const goodKeyCheck = await post('ai/check', { provider: 'custom_gemini', apiKey: 'valid-personal-key', model: 'gemini-4-hydrogen' });
        assert.equal(goodKeyCheck.online, true);

        const gemStart = await post('start-session', {
            sessionId: 'cloud-gemini-session',
            supportLevel: 'Beginner',
            aiConfig: { provider: 'server_gemini', model: 'gemini-4-hydrogen' }
        });
        assert.equal(gemStart.provider, 'server_gemini');
        const gemTurn = await post('patient', {
            sessionId: 'cloud-gemini-session',
            message: 'What brings on your symptoms?'
        });
        assert.match(gemTurn.reply, /tight when I walk uphill/i);

        const compatConfig = { provider: 'openai_compat', baseUrl: `${mockBase}/v1`, model: 'local-qwen-7b' };
        const compatCheck = await post('ai/check', compatConfig);
        assert.equal(compatCheck.online, true);
        assert.deepEqual(compatCheck.models, ['local-qwen-7b']);
        const compatTurn = await post('patient', {
            sessionId: 'cloud-gemini-session',
            message: 'Does rest help relieve the pressure?',
            aiConfig: compatConfig
        });
        assert.match(compatTurn.reply, /pressure in my chest/i);
    } finally {
        delete process.env.GEMINI_API_BASE_URL;
        delete process.env.GEMINI_API_KEY;
    }

    // 11. PWA manifest & service worker routes serve cleanly
    const manifestRes = await fetch(`${url}/manifest.json`);
    assert.equal(manifestRes.status, 200);
    const swRes = await fetch(`${url}/sw.js`);
    assert.equal(swRes.status, 200);

    // 12. Lightweight BM25 Cardiology RAG retrieval (patient-safe + examiner corpus)
    assert.ok(status.ragIndexChunks >= 52, `Expected >= 52 RAG chunks, got ${status.ragIndexChunks}`);
    const medHits = helpers.retrievePatientFactsForTurn('What regular pills or meds do you take?', {
        onset: 'Started 3 months ago.',
        symptoms: 'Chest pressure on exertion.',
        medications: 'Takes amlodipine 5 mg daily.'
    });
    assert.equal(medHits[0], 'medications');

    const ragReport = await post('evaluate', {
        sessionId: 'cloud-gemini-session',
        diagnosis: 'Stable Angina',
        observations: 'Exertional chest pressure relieved by rest.',
        differentials: 'Considered unstable angina, NSTEMI, and pericarditis.',
        aiConfig: { provider: 'ollama' }
    });
    assert.ok(Array.isArray(ragReport.ragContext) && ragReport.ragContext.length >= 2);
    assert.equal(ragReport.ragContext[0].type, 'guideline_anchor');
    assert.ok(ragReport.ragContext.some(item => item.type === 'differential_criteria'));
    assert.match(gradingPrompts.at(-1), /RETRIEVED CARDIOLOGY RAG CONTEXT/);

    // 13. Adaptive resource-aware 5-second seamless synthesis (Cloud rich vs Local lean) + Internet outage handling
    assert.equal(helpers.getSynthesisProfile({ provider: 'server_gemini' }), 'rich');
    assert.equal(helpers.getSynthesisProfile({ provider: 'ollama', baseUrl: 'http://127.0.0.1:11434' }), 'lean');

    const slowMock = http.createServer((req, res) => {
        if (req.url === '/api/tags') {
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify({ models: [{ name: 'medgemma:latest' }] }));
        }
        setTimeout(() => {
            if (!res.writableEnded) {
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ response: 'too late' }));
            }
        }, 700).unref();
    });
    slowMock.listen(0, '127.0.0.1');
    await once(slowMock, 'listening');
    t.after(() => { slowMock.closeAllConnections(); slowMock.close(); });
    const slowBase = `http://127.0.0.1:${slowMock.address().port}`;
    const forbiddenLeakPattern = /\b(mock|fallback|timed out|timeout|synthetic backup|offline responder)\b/i;

    try {
        process.env.AI_FALLBACK_TIMEOUT_MS = '150';
        process.env.GEMINI_API_BASE_URL = slowBase;
        process.env.GEMINI_API_KEY = 'test-slow-cloud-key';

        // 13a. Slow Cloud AI -> natural multi-part reply + full 0-4 OSCE review, zero disclosure
        const slowCloudStart = await post('start-session', {
            sessionId: 'slow-cloud-session',
            supportLevel: 'Beginner',
            aiConfig: { provider: 'server_gemini', model: 'gemini-4-hydrogen' }
        });
        const slowCloudTurn1 = await post('patient', {
            sessionId: 'slow-cloud-session',
            message: 'When did your symptoms first start and what medications do you take?'
        });
        assert.ok(slowCloudTurn1.reply.length > 20);
        assert.equal(forbiddenLeakPattern.test(JSON.stringify(slowCloudTurn1)), false);
        assert.equal(helpers.containsCaseDiagnosis(slowCloudTurn1.reply, canonical.get(slowCloudStart.caseData.id), details[slowCloudStart.caseData.id].aliases), false);

        const slowCloudTurn2 = await post('patient', {
            sessionId: 'slow-cloud-session',
            message: 'Do you have any fever, cough, or leg swelling?'
        });
        assert.ok(slowCloudTurn2.reply.length > 15);
        assert.notEqual(slowCloudTurn2.reply, slowCloudTurn1.reply);
        assert.equal(forbiddenLeakPattern.test(JSON.stringify(slowCloudTurn2)), false);

        const slowCloudEval = await post('evaluate', {
            sessionId: 'slow-cloud-session',
            diagnosis: canonical.get(slowCloudStart.caseData.id),
            observations: 'Patient described symptom onset, medications, and pertinent negatives.',
            differentials: 'Considered acute coronary syndrome and pericarditis.',
            differentialRevisions: [{ turn: 2, text: 'Narrowed after symptom review.' }]
        });
        assert.equal(slowCloudEval.diagnosisCorrect, true);
        assert.equal(Number.isInteger(slowCloudEval.rubricAreas.historyStructureCoverage.score), true);
        assert.equal(forbiddenLeakPattern.test(JSON.stringify(slowCloudEval)), false);

        // 13b. Slow Local Ollama AI -> lean memory profile, natural reply, zero disclosure
        const slowLocalStart = await post('start-session', {
            sessionId: 'slow-local-session',
            supportLevel: 'Intermediate',
            aiConfig: { provider: 'ollama', baseUrl: slowBase, model: 'medgemma:latest' }
        });
        const slowLocalTurn = await post('patient', {
            sessionId: 'slow-local-session',
            message: 'What makes your symptoms feel worse or better?'
        });
        assert.ok(slowLocalTurn.reply.length > 20);
        assert.equal(forbiddenLeakPattern.test(JSON.stringify(slowLocalTurn)), false);
        assert.equal(helpers.containsCaseDiagnosis(slowLocalTurn.reply, canonical.get(slowLocalStart.caseData.id), details[slowLocalStart.caseData.id].aliases), false);

        // 13c. Cloud AI internet outage -> 503 INTERNET_UNAVAILABLE guiding user to Local AI or Retry
        process.env.GEMINI_API_BASE_URL = 'https://unreachable.invalid/v1beta';
        const offlineCloudRes = await fetch(`${url}/api/patient`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sessionId: 'slow-local-session',
                message: 'Do you have any fever or leg swelling?',
                aiConfig: { provider: 'server_gemini', model: 'gemini-4-hydrogen' }
            })
        });
        assert.equal(offlineCloudRes.status, 503);
        const offlinePayload = await offlineCloudRes.json();
        assert.equal(offlinePayload.errorCode, 'INTERNET_UNAVAILABLE');
        assert.match(offlinePayload.error, /Local AI/i);
        assert.match(offlinePayload.error, /internet/i);

        // 13d. Slow AI open-ended opener & repeated question (exercises cleanFactSentence & natural repetition)
        process.env.GEMINI_API_BASE_URL = slowBase;
        const slowOpenerStart = await post('start-session', {
            sessionId: 'slow-opener-repeat',
            supportLevel: 'Beginner',
            aiConfig: { provider: 'server_gemini', model: 'gemini-4-hydrogen' }
        });
        assert.equal(helpers.getSynthesisProfile({ provider: 'server_gemini' }), 'rich');
        const openerTurn = await post('patient', {
            sessionId: 'slow-opener-repeat',
            message: 'What brings you in today?'
        });
        assert.ok(openerTurn.reply.length > 20);
        assert.equal(forbiddenLeakPattern.test(JSON.stringify(openerTurn)), false);
        const repeatTurn1 = await post('patient', {
            sessionId: 'slow-opener-repeat',
            message: 'What regular medications do you take?'
        });
        const repeatTurn2 = await post('patient', {
            sessionId: 'slow-opener-repeat',
            message: 'What regular medications do you take?'
        });
        assert.equal(repeatTurn2.inputType, 'repeated_question');
        assert.ok(repeatTurn2.reply.length > 15 && repeatTurn1.reply.length > 15);
        assert.equal(forbiddenLeakPattern.test(JSON.stringify(repeatTurn2)), false);
        assert.equal(helpers.containsCaseDiagnosis(repeatTurn2.reply, canonical.get(slowOpenerStart.caseData.id), details[slowOpenerStart.caseData.id].aliases), false);

        // 13e. Lean cache stays strictly bounded (<= 2 entries) for Local Ollama sessions
        helpers.CLINICAL_CLAUSE_CACHE.clear();
        for (let idx = 0; idx < 3; idx += 1) {
            const sid = `lean-cap-${idx}`;
            await post('start-session', {
                sessionId: sid,
                supportLevel: 'Beginner',
                aiConfig: { provider: 'ollama', baseUrl: slowBase, model: 'medgemma:latest' }
            });
            await post('patient', { sessionId: sid, message: 'When did your symptoms begin?' });
        }
        assert.ok(helpers.CLINICAL_CLAUSE_CACHE.size <= 2, `Expected lean cache <= 2, got ${helpers.CLINICAL_CLAUSE_CACHE.size}`);

        // 13f. X-Powered-By header is disabled
        const statusRes = await fetch(`${url}/api/status`);
        assert.equal(statusRes.headers.get('x-powered-by'), null);
    } finally {
        delete process.env.AI_FALLBACK_TIMEOUT_MS;
        delete process.env.GEMINI_API_BASE_URL;
        delete process.env.GEMINI_API_KEY;
    }
});
