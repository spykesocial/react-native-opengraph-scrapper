import { expect } from 'chai';
import { requestAndResultsFormatter } from '../../src/request.js';
import { createMockFetchResponse } from '../helpers/mockFetch.js';

const requestOptions = {
  url: 'https://example.com',
  timeout: 20,
  headers: {},
  peekSize: 1024,
};
const sandbox = sinon.createSandbox();

describe('requestAndResultsFormatter', function () {
  afterEach(function () {
    sandbox.restore();
  });

  it('aborts when the response body stalls', async function () {
    let signal: AbortSignal | null | undefined;
    const response = createMockFetchResponse('<html><head><title>Page</title></head></html>');
    response.arrayBuffer = () => new Promise<ArrayBuffer>(() => undefined);
    sandbox.stub(global, 'fetch').callsFake(async (_input, init) => {
      signal = init?.signal;
      return response;
    });

    let caught: unknown;
    try {
      await requestAndResultsFormatter(requestOptions);
    } catch (error) {
      caught = error;
    }

    expect(caught).to.be.instanceOf(Error);
    expect((caught as Error).message).to.equal('Request timed out');
    expect((caught as Error).name).to.equal('AbortError');
    expect(signal?.aborted).to.equal(true);
  });

  it('rejects when fetch ignores the abort signal', async function () {
    let signal: AbortSignal | null | undefined;
    sandbox.stub(global, 'fetch').callsFake((_input, init) => {
      signal = init?.signal;
      return new Promise<Response>(() => undefined);
    });

    let caught: unknown;
    try {
      await requestAndResultsFormatter(requestOptions);
    } catch (error) {
      caught = error;
    }

    expect((caught as Error).message).to.equal('Request timed out');
    expect(signal?.aborted).to.equal(true);
  });

  it('clears the timeout after reading the body', async function () {
    const clock = sandbox.useFakeTimers();
    sandbox.stub(global, 'fetch').resolves(createMockFetchResponse('<html><head><title>Page</title></head></html>'));

    const result = await requestAndResultsFormatter(requestOptions);

    expect(result.ogObject.ogTitle).to.equal('Page');
    expect(clock.countTimers()).to.equal(0);
  });

  it('detects charset from bytes when only text responses are available', async function () {
    const body = '<html><head><title>café ✓</title></head></html>';
    const response = createMockFetchResponse(body, { headers: { 'content-type': 'text/html' } });
    delete (response as { arrayBuffer?: Response['arrayBuffer'] }).arrayBuffer;
    sandbox.stub(global, 'fetch').resolves(response);

    const result = await requestAndResultsFormatter(requestOptions);

    expect(result.ogObject.ogTitle).to.equal('café ✓');
    expect(result.ogObject.charset).to.equal('UTF-8');
  });

  it('uses UTF-8 when byte encoding APIs are unavailable', async function () {
    const body = '<html><head><title>café ✓</title></head></html>';
    const response = createMockFetchResponse(body, { headers: { 'content-type': 'text/html' } });
    delete (response as { arrayBuffer?: Response['arrayBuffer'] }).arrayBuffer;
    sandbox.stub(globalThis, 'TextEncoder').value(undefined);
    sandbox.stub(global, 'fetch').resolves(response);

    const result = await requestAndResultsFormatter(requestOptions);

    expect(result.ogObject.ogTitle).to.equal('café ✓');
    expect(result.ogObject.charset).to.equal('utf8');
  });
});
