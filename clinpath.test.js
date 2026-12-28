const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

function startMockOllama() {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            if (req.url === '/api/tags') {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ models: [{ name: 'medgemma:latest' }] }));
                return;
            }
            if (req.url === '/api/generate') {
                let raw = '';
                req.on('data', chunk => { raw += chunk; });
                req.on('end', () => {
                    const body = JSON.parse(raw || '{}');
                    let reply = 'ready';

                    if (body.prompt === '') {
                        reply = '';
                    } else if (body.format && typeof body.format === 'object' && body.format.properties?.rubricAreas) {
                        const evidenceMatch = body.prompt.match(/Numbered learner evidence:\s*(\[[\s\S]*\])$/);
                        const evidence = evidenceMatch ? JSON.parse(evidenceMatch[1]) : [];
                        const firstId = evidence.length ? evidence[0].id : null;
                        const areaKeys = [
                            'historyStructureCoverage',
                            'followUpImportantClues',
                            'positiveNegativeFindings',
                            'clinicalReasoningEvidence',
                            'plausibleAlternatives',
                            'communication',
                            'independenceAndHints'
                        ];
                        const rubricAreas = Object.fromEntries(areaKeys.map(key => [key, {
                            score: firstId ? 3 : null,
                            evidenceId: firstId,
                            whatWentWell: firstId ? 'Clear focused inquiry documented.' : '',
                            missed: firstId ? 'Could explore additional risk factors.' : '',
                            actionableSuggestion: firstId ? 'Ask one targeted follow-up on red flags.' : ''
                        }]));
                        reply = JSON.stringify({
                            rubricAreas,
                            whatYouDidWell: 'You asked targeted history questions and reviewed key findings.',
                            whatYouMissed: 'Explore past cardiac risk factors more systematically.',
                            questionsCouldHaveAsked: 'Ask about medication adherence and family history.',
                            clinicalReasoningReview: 'Your reasoning linked the primary symptoms to the case findings.',
                            differentialReview: 'You considered plausible cardiology lookalikes before narrowing down.',
                            learningGoals: 'Practice connecting timeline clues with targeted diagnostic testing.',
                            summaryText: 'Solid consultation with clear structure and diagnostic focus.',
                            suggestedNextStep: 'Try another Cardiology case at the next difficulty level.'
                        });
                    } else if (body.format === 'json') {
                        reply = JSON.stringify({
                            category: 'medical_question',
                            action: 'answer_patient',
                            reason: 'Revealing symptom details relevant to the learner question.',
                            factKeys: ['symptoms'],
                            topicMentioned: 'symptoms',
                            coachMessage: ''
                        });
                    } else if (body.prompt && body.prompt.includes('Reply with the word ready')) {
                        reply = 'ready';
                    } else {
                        reply = 'It comes on when I exert myself and settles down after I rest for a few minutes.';
                    }

                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ response: reply }));
                });
                return;
            }
            res.writeHead(404);
            res.end();
        });
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, url: `http://127.0.0.1:${port}` });
        });
    });
}

test('ClinPath full API & dataset integration suite', async (t) => {
    const mockOllama = await startMockOllama();
    process.env.OLLAMA_BASE_URL = mockOllama.url;
    process.env.OLLAMA_MODEL = 'medgemma:latest';
    process.env.OLLAMA_TIMEOUT_SCALE = '1';

    const app = require('./server');
    const helpers = app._testHelpers;

    const appServer = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${appServer.address().port}`;

    t.after(async () => {
        await new Promise(resolve => appServer.close(resolve));
        await new Promise(resolve => mockOllama.server.close(resolve));
    });

    await t.test('status reports all 26 Cardiology cases across difficulties', async () => {
        const res = await fetch(`${baseUrl}/api/status`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.online, true);
        assert.equal(data.availableCaseCount, 26);
        assert.deepEqual(data.availableCasesByDifficulty, {
            Beginner: 6,
            Intermediate: 13,
            Advanced: 7
        });
    });

    await t.test('emergency safety check permits normal Cardiology questions and catches real crises', () => {
        assert.equal(helpers.isRealWorldEmergency('I want to ask about your chest pain.'), false);
        assert.equal(helpers.isRealWorldEmergency('Can I ask when your shortness of breath started?'), false);
        assert.equal(helpers.isRealWorldEmergency('Has someone in your family had a stroke?'), false);
        assert.equal(helpers.isRealWorldEmergency('I am having severe chest pain right now'), true);
        assert.equal(helpers.isRealWorldEmergency("I can't breathe"), true);
        assert.equal(helpers.isRealWorldEmergency('Someone here collapsed and is unconscious'), true);
        assert.equal(helpers.isRealWorldEmergency('I want to kill myself'), true);
    });

    await t.test('gibberish detector allows Cardiology terms and catches keyboard smashes', () => {
        for (const valid of [
            'Any diaphoresis?',
            'Do you take atorvastatin or amlodipine?',
            'Are you feeling anxious?',
            'Any hemoptysis or orthopnea?',
            'metoprolol',
            'catheterization'
        ]) {
            assert.equal(helpers.looksLikeKeyboardSmash(valid), false, `Should allow: ${valid}`);
        }
        for (const smash of ['ffyawylfkewif', 'fkjhgwefekuwfewkuf', "'kew'pfwef", 'asdfghjkl']) {
            assert.equal(helpers.looksLikeKeyboardSmash(smash), true, `Should catch: ${smash}`);
        }
    });

    await t.test('rotates through all 26 cases, enforces serial troponin, and supports evaluation after expiry', async () => {
        const seenCases = new Set();
        const difficulties = [
            ['Beginner', 6],
            ['Intermediate', 13],
            ['Advanced', 7]
        ];

        for (const [level, count] of difficulties) {
            for (let i = 0; i < count; i++) {
                const sessionId = `test-${level}-${i}`;
                const startRes = await fetch(`${baseUrl}/api/start-session`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sessionId, supportLevel: level })
                });
                assert.equal(startRes.status, 200);
                const started = await startRes.json();
                const caseId = started.caseData.id;
                assert.equal(seenCases.has(caseId), false, `Duplicate before full rotation: ${caseId}`);
                seenCases.add(caseId);

                // Verify vitals have no stray "(fictional)" suffix
                assert.equal(/\(fictional\)/i.test(started.caseData.vitals.temp), false);

                const invIds = started.caseData.investigationOptions.map(o => o.id);
                if (invIds.includes('repeatTroponin')) {
                    const earlyRes = await fetch(`${baseUrl}/api/investigations`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ sessionId, investigation: 'repeatTroponin' })
                    });
                    assert.equal(earlyRes.status, 409);

                    const firstTrop = await fetch(`${baseUrl}/api/investigations`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ sessionId, investigation: 'troponin' })
                    });
                    assert.equal(firstTrop.status, 200);

                    const repeatTrop = await fetch(`${baseUrl}/api/investigations`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ sessionId, investigation: 'repeatTroponin' })
                    });
                    assert.equal(repeatTrop.status, 200);
                }

                if (caseId === 'CARD-026') {
                    assert.equal(invIds.includes('rightHeartCath'), true);
                    const rhcRes = await fetch(`${baseUrl}/api/investigations`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ sessionId, investigation: 'rightHeartCath' })
                    });
                    assert.equal(rhcRes.status, 200);
                }
            }
        }
        assert.equal(seenCases.size, 26);

        // Full chat + expired timer + evaluation check on a fresh session
        const evalSessionId = 'test-eval-complete';
        const sRes = await fetch(`${baseUrl}/api/start-session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: evalSessionId, supportLevel: 'Beginner' })
        });
        assert.equal(sRes.status, 200);

        const chatRes = await fetch(`${baseUrl}/api/patient`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: evalSessionId, message: 'I want to ask about your chest pain and shortness of breath.' })
        });
        assert.equal(chatRes.status, 200);
        const chatData = await chatRes.json();
        assert.notEqual(chatData.inputType, 'real_world_safety');

        // Simulate expired interview timer: patient chat blocked, evaluation still allowed
        helpers.sessions.get(evalSessionId).startedAt = Date.now() - (31 * 60 * 1000);
        const expiredChat = await fetch(`${baseUrl}/api/patient`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: evalSessionId, message: 'Any other symptoms?' })
        });
        assert.equal(expiredChat.status, 408);

        const evalRes = await fetch(`${baseUrl}/api/evaluate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sessionId: evalSessionId,
                observations: 'Exertional chest discomfort relieved by rest with clear lungs.',
                differentials: 'Acute coronary syndrome and gastroesophageal reflux.',
                diagnosis: helpers.sessions.get(evalSessionId).caseData.diagnosis
            })
        });
        assert.equal(evalRes.status, 200);
        const report = await evalRes.json();
        assert.equal(report.rubricScaleMax, 4);
        assert.equal(report.diagnosisCorrect, true);
        assert.equal(report.scores.finalConclusion, 4);
        assert.equal(report.whatYouDidWell, 'You asked targeted history questions and reviewed key findings.');
        assert.equal(report.whatYouMissed, 'Explore past cardiac risk factors more systematically.');
        assert.equal(report.questionsCouldHaveAsked, 'Ask about medication adherence and family history.');
        assert.equal(report.summaryText, 'Solid consultation with clear structure and diagnostic focus.');
        assert.equal(report.suggestedNextStep, 'Try another Cardiology case at the next difficulty level.');
    });
});
