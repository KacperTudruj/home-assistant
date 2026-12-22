const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup({ secure = true, permissionError, request, permission, contentBytes = 10 } = {}) {
    function element() { return { textContent: '', dataset: {}, value: '', events: {}, setAttribute(k, v) { this[k] = v; }, addEventListener(k, fn) { this.events[k] = fn; } }; }
    const button = element();
    const cancelButton = element();
    const status = element();
    const composer = element();
    const listeners = {};
    const timers = new Map();
    const sent = [];
    const recorders = [];
    let mediaCalls = 0;
    let stopped = 0;
    let busy = false;
    let nextTimer = 0;
    const stream = { getTracks() { return [{ stop() { stopped++; } }]; } };
    class Recorder {
        static isTypeSupported(type) { return type.startsWith('audio/webm'); }
        constructor(_stream, config) { this.mimeType = config.mimeType; this.state = 'inactive'; recorders.push(this); }
        start() { this.state = 'recording'; }
        stop() {
            this.state = 'inactive';
            this.ondataavailable({ data: new Blob([Buffer.alloc(contentBytes)], { type: this.mimeType }) });
            this.finished = this.onstop();
        }
    }
    const context = vm.createContext({
        Blob, AbortController, console, isSecureContext: secure, MediaRecorder: Recorder,
        navigator: { mediaDevices: { async getUserMedia(constraints) {
            mediaCalls++;
            assert.equal(constraints.video, false);
            if (permissionError) { const error = new Error('Denied'); error.name = permissionError; throw error; }
            if (permission) await permission;
            return stream;
        } } },
        setTimeout(fn, ms) { assert.equal(ms, 55000); const id = ++nextTimer; timers.set(id, fn); return id; },
        clearTimeout(id) { timers.delete(id); },
        document: { hidden: false, addEventListener(k, fn) { listeners[k] = fn; } },
        addEventListener(k, fn) { listeners[k] = fn; },
        async chatRequest(url, options) {
            sent.push({ url, options });
            return request ? request(url, options) : { text: 'Rozpoznany tekst' };
        },
    });
    const source = fs.readFileSync(path.resolve(__dirname, '../../../../public/js/modules/ai-chat-voice.js'), 'utf8')
        .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
    vm.runInContext(source, context);
    context.initChatVoice({ button, cancelButton, status, composer, isAvailable: () => !busy, onBusy(value) { busy = value; } });
    return { button, cancelButton, status, composer, sent, timers, recorders, context, listeners,
        click() { return button.events.click(); }, cancel() { return cancelButton.events.click(); },
        get mediaCalls() { return mediaCalls; }, get stopped() { return stopped; }, get busy() { return busy; } };
}

test('recording starts only after clicking and transcription remains an editable unsent draft', async () => {
    //Given
    const state = setup();
    state.composer.value = 'Początek';
    assert.equal(state.mediaCalls, 0);
    //When
    await state.click();
    assert.equal(state.busy, true);
    state.click();
    await state.recorders[0].finished;
    //Then
    assert.equal(state.mediaCalls, 1);
    assert.ok(state.stopped > 0);
    assert.equal(state.sent.length, 1);
    assert.equal(state.sent[0].url, '/transcriptions');
    assert.ok(state.sent[0].options.audio instanceof Blob);
    assert.equal(state.composer.value, 'Początek\nRozpoznany tekst');
    assert.match(state.status.textContent, /poprawić/);
    assert.equal(state.busy, false);
    assert.equal(state.timers.size, 0);
});

test('HTTP, permission denial, missing and occupied microphones leave typed text unchanged', async () => {
    //Given / When / Then
    for (const [options, expected] of [
        [{ secure: false }, /HTTPS/], [{ permissionError: 'NotAllowedError' }, /zgody/],
        [{ permissionError: 'NotFoundError' }, /znaleziono mikrofonu/], [{ permissionError: 'NotReadableError' }, /inną aplikację/],
    ]) {
        const state = setup(options);
        state.composer.value = 'Zachowaj tekst';
        await state.click();
        assert.match(state.status.textContent, expected);
        assert.equal(state.composer.value, 'Zachowaj tekst');
        assert.equal(state.sent.length, 0);
        assert.equal(state.busy, false);
    }
});

test('cancel, backgrounding and oversized chunks discard audio without a request', async () => {
    //Given / When / Then
    for (const action of ['cancel', 'background', 'oversize']) {
        const state = setup({ contentBytes: action === 'oversize' ? 5 * 1024 * 1024 + 1 : 10 });
        await state.click();
        if (action === 'cancel') state.cancel();
        else if (action === 'background') { state.context.document.hidden = true; state.listeners.visibilitychange(); }
        else state.click();
        await state.recorders[0].finished;
        assert.ok(state.stopped > 0);
        assert.equal(state.sent.length, 0);
        assert.equal(state.busy, false);
        assert.equal(state.timers.size, 0);
    }
});

test('cancel while permission is pending closes a stream granted later', async () => {
    //Given
    let allow;
    const state = setup({ permission: new Promise(resolve => { allow = resolve; }) });
    //When
    const starting = state.click();
    state.cancel();
    allow();
    await starting;
    //Then
    assert.equal(state.stopped, 1);
    assert.equal(state.recorders.length, 0);
    assert.equal(state.sent.length, 0);
    assert.equal(state.busy, false);
});

test('the duration limit stops capture and STT failures preserve the previous draft', async () => {
    //Given
    const state = setup({ request() { throw new Error('STT jest niedostępne'); } });
    state.composer.value = 'Poprzedni tekst';
    await state.click();
    //When
    [...state.timers.values()][0]();
    await state.recorders[0].finished;
    //Then
    assert.ok(state.stopped > 0);
    assert.equal(state.busy, false);
    assert.equal(state.composer.value, 'Poprzedni tekst');
    assert.match(state.status.textContent, /STT jest niedostępne/);
    assert.equal(state.sent.length, 1);
});

test('canceling an in-flight transcription never inserts its late result', async () => {
    //Given
    let finish;
    const state = setup({ request: () => new Promise(resolve => { finish = resolve; }) });
    await state.click();
    state.click();
    //When
    state.cancel();
    finish({ text: 'Spóźniona odpowiedź' });
    await state.recorders[0].finished;
    //Then
    assert.equal(state.sent[0].options.signal.aborted, true);
    assert.equal(state.composer.value, '');
    assert.equal(state.busy, false);
});
