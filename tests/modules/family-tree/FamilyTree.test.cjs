const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { NextcloudFamilyTreeProvider } = require('../../../src/modules/family-tree/infrastructure/NextcloudFamilyTreeProvider');
const { GetFamilyTreeFileUseCase } = require('../../../src/modules/family-tree/application/GetFamilyTreeFileUseCase');
const { FamilyTreeController } = require('../../../src/modules/family-tree/interface/FamilyTreeController');
const { FamilyTreeRoutes } = require('../../../src/modules/family-tree/interface/FamilyTreeRoutes');
const { basicAuth } = require('../../../src/shared/middleware/basicAuth');

async function listen(server) {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${server.address().port}`;
}

async function close(server) {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

test('Family Tree serves the fixed Nextcloud files behind application authentication', async t => {
    const previousUser = process.env.BASIC_AUTH_USER;
    const previousPassword = process.env.BASIC_AUTH_PASSWORD;
    process.env.BASIC_AUTH_USER = 'frodo';
    process.env.BASIC_AUTH_PASSWORD = 'shire-test-password';
    t.after(() => {
        if (previousUser === undefined) delete process.env.BASIC_AUTH_USER;
        else process.env.BASIC_AUTH_USER = previousUser;
        if (previousPassword === undefined) delete process.env.BASIC_AUTH_PASSWORD;
        else process.env.BASIC_AUTH_PASSWORD = previousPassword;
    });

    const html = '<!doctype html><meta charset="utf-8"><title>Drzewo</title><script>fetch("./rodzina.json")</script>';
    const json = JSON.stringify({ title: 'Rodzina testowa' });
    const requests = [];
    let upstreamStatus = 200;
    const upstream = http.createServer((req, res) => {
        requests.push({ path: req.url, authorization: req.headers.authorization });
        if (upstreamStatus !== 200) {
            res.writeHead(upstreamStatus, upstreamStatus === 302 ? { Location: '/other-file' } : {});
            res.end('Private upstream error: rivendell-test-password');
            return;
        }
        res.setHeader('Content-Disposition', 'attachment');
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(req.url.endsWith('/rodzina.json') ? json : html);
    });
    const upstreamUrl = await listen(upstream);
    t.after(() => close(upstream));

    const provider = new NextcloudFamilyTreeProvider({
        webdavUrl: `${upstreamUrl}/remote.php/dav/files/Kacper`,
        username: 'Kacper',
        password: 'rivendell-test-password',
        directory: 'main/Family Tree',
    });
    const app = express();
    app.use(basicAuth);
    app.use(FamilyTreeRoutes(new FamilyTreeController(new GetFamilyTreeFileUseCase(provider))));
    const appServer = http.createServer(app);
    const appUrl = await listen(appServer);
    t.after(() => close(appServer));

    const authorization = `Basic ${Buffer.from('frodo:shire-test-password').toString('base64')}`;
    const request = (path, options = {}) => fetch(`${appUrl}${path}`, {
        headers: { Authorization: authorization },
        ...options,
    });

    await t.test('anonymous requests cannot fetch either file or the redirect', async () => {
        for (const path of ['/family-tree', '/family-tree/', '/family-tree/rodzina.json']) {
            const response = await fetch(`${appUrl}${path}`, { redirect: 'manual' });
            assert.equal(response.status, 401);
        }
        assert.equal(requests.length, 0);
    });

    await t.test('the tile URL redirects once to a directory URL for relative JSON loading', async () => {
        const response = await request('/family-tree', { redirect: 'manual' });
        assert.equal(response.status, 302);
        assert.equal(response.headers.get('location'), '/family-tree/');
        assert.equal(requests.length, 0);
    });

    await t.test('HTML and its relative JSON are served inline with the correct types', async () => {
        const page = await request('/family-tree');
        assert.equal(page.status, 200);
        assert.equal(page.url, `${appUrl}/family-tree/`);
        assert.match(page.headers.get('content-type'), /^text\/html; charset=utf-8$/);
        assert.equal(page.headers.get('content-disposition'), null);
        assert.equal(page.headers.get('cache-control'), 'no-store');
        assert.equal(await page.text(), html);

        const data = await fetch(new URL('./rodzina.json', page.url), {
            headers: { Authorization: authorization },
        });
        assert.equal(data.status, 200);
        assert.match(data.headers.get('content-type'), /^application\/json; charset=utf-8$/);
        assert.equal(data.headers.get('cache-control'), 'no-store');
        assert.equal(await data.text(), json);
        assert.deepEqual(requests.map(value => value.path), [
            '/remote.php/dav/files/Kacper/main/Family%20Tree/HTML_DLA_RODZICOW.html',
            '/remote.php/dav/files/Kacper/main/Family%20Tree/rodzina.json',
        ]);
        const upstreamAuthorization = `Basic ${Buffer.from('Kacper:rivendell-test-password').toString('base64')}`;
        assert.ok(requests.every(value => value.authorization === upstreamAuthorization));
    });

    await t.test('other filenames are not exposed', async () => {
        const count = requests.length;
        assert.equal((await request('/family-tree/another-family.json')).status, 404);
        assert.equal(requests.length, count);
    });

    await t.test('Nextcloud errors and redirects produce a safe error without following redirects', async () => {
        for (const status of [401, 404, 302]) {
            upstreamStatus = status;
            const count = requests.length;
            const response = await request('/family-tree/');
            assert.equal(response.status, 502);
            assert.equal(response.headers.get('cache-control'), 'no-store');
            assert.match(await response.text(), /^Nie udało się pobrać pliku Family Tree\./);
            assert.equal(requests.length, count + 1);
        }
        upstreamStatus = 200;
    });

    await t.test('missing configuration fails only when a Family Tree file is requested', async () => {
        const unconfigured = new NextcloudFamilyTreeProvider({
            webdavUrl: '', username: '', password: '', directory: '',
        });
        await assert.rejects(unconfigured.getFile('rodzina.json'), /configuration is missing/);
    });
});
