import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { handleRequest } from './index.mjs';

async function request(method, url, body = '') {
  const req = Readable.from([body]);
  req.method = method;
  req.url = url;
  const response = { status: 0, headers: {}, body: '' };
  const res = {
    writeHead(status, headers) { response.status = status; response.headers = headers; },
    end(data) { response.body = data?.toString() ?? ''; },
  };
  await handleRequest(req, res);
  return response;
}

test('API returns gas data and a usable simulation trajectory', async () => {
  const gases = await request('GET', '/api/gases');
  assert.equal(gases.status, 200);
  assert.match(gases.headers['Content-Type'], /application\/json/);
  assert.equal(JSON.parse(gases.body).gases.length, 4);

  const result = await request('POST', '/api/simulate', JSON.stringify({
    process: 'isothermal', gas: 'nitrogen',
    initial: { temperature: 300, volume: 10, moles: 0.3 }, target: 6,
  }));
  assert.equal(result.status, 200);
  const trajectory = JSON.parse(result.body);
  assert.equal(trajectory.states.length, 61);
  assert.equal(trajectory.final.volume, 6);
  assert.match(trajectory.explanation, /сжатии/);
});

test('API rejects malformed and oversized input', async () => {
  const malformed = await request('POST', '/api/simulate', '{');
  assert.equal(malformed.status, 400);
  assert.equal(JSON.parse(malformed.body).error.code, 'VALIDATION_ERROR');

  const oversized = await request('POST', '/api/simulate', 'x'.repeat(16_385));
  assert.equal(oversized.status, 413);
});
