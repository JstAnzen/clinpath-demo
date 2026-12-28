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
            return res.end(JSON.stringify({ models: [{ name: 'medgemma:latest' }] }));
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
});
