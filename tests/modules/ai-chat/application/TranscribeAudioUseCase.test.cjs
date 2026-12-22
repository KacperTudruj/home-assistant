const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TranscribeAudioUseCase } = require('../../../../src/modules/ai-chat/application/TranscribeAudioUseCase');
const { MAX_AUDIO_BYTES } = require('../../../../src/modules/ai-chat/domain/SpeechTranscriber');

test('transcribes only supported bounded audio and returns a draft without sending chat', async () => {
    //Given
    const calls = [];
    const service = new TranscribeAudioUseCase({ async transcribe(audio) { calls.push(audio); return ' Cześć po polsku '; } });
    const data = Buffer.from('audio-test');
    //When
    const result = await service.execute(data, 'audio/webm;codecs=opus');
    //Then
    assert.deepEqual(result, { text: 'Cześć po polsku' });
    assert.deepEqual(calls, [{ data, contentType: 'audio/webm' }]);
    for (const [body, type, code] of [
        [Buffer.alloc(0), 'audio/webm', 'INVALID_AUDIO'], ['not audio', 'audio/webm', 'INVALID_AUDIO'],
        [data, 'video/webm', 'UNSUPPORTED_AUDIO'], [Buffer.alloc(MAX_AUDIO_BYTES + 1), 'audio/webm', 'AUDIO_TOO_LARGE'],
    ]) await assert.rejects(service.execute(body, type), { code });
    assert.equal(calls.length, 1);
});

test('silence is reported without creating an empty draft', async () => {
    //Given
    const service = new TranscribeAudioUseCase({ async transcribe() { return '  '; } });
    //When / Then
    await assert.rejects(service.execute(Buffer.from('audio'), 'audio/ogg'), { code: 'NO_SPEECH' });
});
