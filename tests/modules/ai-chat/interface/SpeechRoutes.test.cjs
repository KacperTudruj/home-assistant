const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { SpeechRoutes } = require('../../../../src/modules/ai-chat/interface/SpeechRoutes');
const { TranscribeAudioUseCase } = require('../../../../src/modules/ai-chat/application/TranscribeAudioUseCase');
const { SpeechError, MAX_AUDIO_BYTES } = require('../../../../src/modules/ai-chat/domain/SpeechTranscriber');
const { basicAuth } = require('../../../../src/shared/middleware/basicAuth');

test('audio endpoint requires Basic Auth, bounds uploads and preserves JSON chat parser settings', async t => {
    //Given
    const oldUser = process.env.BASIC_AUTH_USER;
    const oldPassword = process.env.BASIC_AUTH_PASSWORD;
    process.env.BASIC_AUTH_USER = 'stt-test'; process.env.BASIC_AUTH_PASSWORD = 'password';
    t.after(() => {
        if (oldUser === undefined) delete process.env.BASIC_AUTH_USER; else process.env.BASIC_AUTH_USER = oldUser;
        if (oldPassword === undefined) delete process.env.BASIC_AUTH_PASSWORD; else process.env.BASIC_AUTH_PASSWORD = oldPassword;
    });
    const received = [];
    let failure;
    const app = express();
    app.use(express.json());
    app.use(basicAuth);
    app.use('/api', SpeechRoutes(new TranscribeAudioUseCase({ async transcribe(audio) {
        received.push(audio); if (failure) throw failure; return 'Tekst do sprawdzenia';
    } })));
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const url = `http://127.0.0.1:${server.address().port}/api/ai-chat/transcriptions`;
    const auth = `Basic ${Buffer.from('stt-test:password').toString('base64')}`;
    const send = (body, type = 'audio/webm;codecs=opus') => fetch(url, { method: 'POST', headers: { Authorization: auth, 'Content-Type': type }, body });
    //When / Then
    assert.equal((await fetch(url, { method: 'POST', body: 'test' })).status, 401);
    assert.equal(received.length, 0);
    const largeValidAudio = Buffer.alloc(110000, 1); // Larger than the global JSON limit.
    const response = await send(largeValidAudio);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { text: 'Tekst do sprawdzenia' });
    assert.deepEqual(received[0].data, largeValidAudio);
    assert.equal((await send('{}', 'application/json')).status, 415);
    assert.equal((await send(Buffer.alloc(0))).status, 422);
    assert.equal((await send(Buffer.alloc(MAX_AUDIO_BYTES + 1))).status, 413);
    assert.equal(received.length, 1);
    for (const [code, status] of [['STT_TIMEOUT', 504], ['STT_UNAVAILABLE', 503], ['STT_NOT_CONFIGURED', 503],
        ['AUDIO_TOO_LONG', 413], ['NO_SPEECH', 422], ['STT_UPSTREAM_ERROR', 502]]) {
        failure = new SpeechError(code, 'Problem');
        const result = await send(Buffer.from('test'));
        assert.equal(result.status, status);
        assert.deepEqual(await result.json(), { error: 'Problem', code });
    }
});
