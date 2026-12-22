const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { HttpSpeechTranscriber } = require('../../../../src/modules/ai-chat/infrastructure/HttpSpeechTranscriber');

const token = 'test-token-for-local-stt-'.repeat(2);
const audio = { data: Buffer.from('test-recording'), contentType: 'audio/webm' };

async function upstream(t, handler) {
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    return `http://127.0.0.1:${server.address().port}`;
}

test('forwards raw audio and a server-only token without redirects or model operations', async t => {
    //Given
    const requests = [];
    const baseUrl = await upstream(t, async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        requests.push({ path: req.url, method: req.method, headers: req.headers, audio: Buffer.concat(chunks) });
        res.setHeader('Content-Type', 'application/json');
        res.end('{"text":"Cześć"}');
    });
    //When
    const provider = new HttpSpeechTranscriber({ baseUrl, token });
    assert.equal(await provider.transcribe(audio), 'Cześć');
    //Then
    assert.equal(requests.length, 1);
    assert.equal(requests[0].path, '/transcribe');
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].headers.authorization, `Bearer ${token}`);
    assert.equal(requests[0].headers['content-type'], 'audio/webm');
    assert.deepEqual(requests[0].audio, audio.data);
});

test('configuration, upstream errors and invalid responses produce safe typed errors', async t => {
    //Given
    let status = 200;
    let body = '{}';
    let calls = 0;
    const baseUrl = await upstream(t, (_req, res) => {
        calls++;
        res.writeHead(status, { 'Content-Type': 'application/json', Location: '/unexpected' });
        res.end(body);
    });
    const provider = new HttpSpeechTranscriber({ baseUrl, token });
    //When / Then
    for (const config of [{ baseUrl: '', token }, { baseUrl, token: '' }, { baseUrl: 'ftp://invalid', token },
        { baseUrl: 'http://user:password@example.invalid', token }]) {
        await assert.rejects(new HttpSpeechTranscriber(config).transcribe(audio), { code: 'STT_NOT_CONFIGURED' });
    }
    assert.equal(calls, 0);
    for (const [upstreamStatus, responseBody, expected] of [
        [401, '{}', 'STT_NOT_CONFIGURED'], [429, '{}', 'STT_BUSY'],
        [413, '{"code":"AUDIO_TOO_LONG"}', 'AUDIO_TOO_LONG'], [413, '{}', 'AUDIO_TOO_LARGE'],
        [415, '{}', 'UNSUPPORTED_AUDIO'], [422, '{"code":"NO_SPEECH"}', 'NO_SPEECH'], [422, '{}', 'INVALID_AUDIO'],
        [500, 'private-details', 'STT_UPSTREAM_ERROR'], [302, '{}', 'STT_UPSTREAM_ERROR'],
        [200, '{}', 'STT_UPSTREAM_ERROR'], [200, 'not-json', 'STT_UPSTREAM_ERROR'],
        [200, JSON.stringify({ text: 'x'.repeat(4001) }), 'STT_UPSTREAM_ERROR'],
    ]) {
        status = upstreamStatus; body = responseBody;
        const before = calls;
        await assert.rejects(provider.transcribe(audio), error => {
            assert.equal(error.code, expected);
            assert.ok(!error.message.includes(token));
            assert.doesNotMatch(error.message, /private-details/);
            return true;
        });
        assert.equal(calls, before + 1);
    }
});

test('offline PC and a stalled STT request are handled', async t => {
    //Given
    const baseUrl = await upstream(t, (_req, _res) => {});
    const silent = new HttpSpeechTranscriber({ baseUrl, token, timeoutMs: 80 });
    //When / Then
    await assert.rejects(silent.transcribe(audio), { code: 'STT_TIMEOUT' });
    const server = http.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const offlineUrl = `http://127.0.0.1:${server.address().port}`;
    await new Promise(resolve => server.close(resolve));
    await assert.rejects(new HttpSpeechTranscriber({ baseUrl: offlineUrl, token }).transcribe(audio), { code: 'STT_UNAVAILABLE' });
});
