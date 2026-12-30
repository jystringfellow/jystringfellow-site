import type { AlgoLensWorkspaceTestCase } from '../AlgoLensWorkspace.tsx';

export type ExecutedTestResult = {
  description: string;
  passed: boolean;
  expected: string;
  actual?: string;
  error?: string;
};

type RunnerReply = { results: ExecutedTestResult[] } | { error: string };

// This document has an opaque origin and only starts a blob worker. The learner's
// source is passed by message and is evaluated in the worker, never in the frame.
const runnerDocument = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:">
<script>
  addEventListener('message', (event) => {
    if (event.source !== parent || event.ports.length !== 1) return;
    const [port] = event.ports;
    const script = ${JSON.stringify(String.raw`
      const send = self.postMessage.bind(self);
      const stringify = JSON.stringify.bind(JSON);

      function serialize(value) {
        if (value === undefined) return undefined;

        return stringify(value, (_, item) => {
          if (item === undefined || typeof item === 'function' || typeof item === 'symbol' ||
              (typeof item === 'number' && !Number.isFinite(item))) {
            throw new Error('Return a JSON-compatible value.');
          }
          if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
          return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]));
        });
      }

      self.onmessage = async ({ data: { code, functionName, tests } }) => {
        try {
          const factory = new Function(
            code + '\n;return typeof ' + functionName + ' === "function" ? ' + functionName + ' : null;'
          );
          const candidate = factory();
          if (!candidate) throw new Error('Define a function named ' + functionName + '.');

          const results = [];
          for (const { description, args, expected } of tests) {
            const expectedValue = serialize(expected);
            const expectedText = expectedValue ?? "undefined";
            try {
              const actual = await candidate(...args);
              const actualValue = serialize(actual);
              if (actualValue && actualValue.length > 8000) throw new Error('The output is too large to show.');
              const passed = actualValue === expectedValue;
              results.push({ description, passed, expected: expectedText, actual: actualValue });
            } catch (error) {
              results.push({ description, passed: false, expected: expectedText, error: String(error).slice(0, 1000) });
            }
          }
          send({ results });
        } catch (error) {
          send({ error: String(error).slice(0, 1000) });
        }
      };
    `)};
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    try {
      const worker = new Worker(url);
      worker.onmessage = ({ data }) => {
        port.postMessage(data);
        worker.terminate();
        URL.revokeObjectURL(url);
      };
      worker.onerror = () => {
        port.postMessage({ error: 'The test worker stopped unexpectedly.' });
        worker.terminate();
        URL.revokeObjectURL(url);
      };
      worker.postMessage(event.data);
    } catch {
      port.postMessage({ error: 'This browser could not start the test worker.' });
      URL.revokeObjectURL(url);
    }
  }, { once: true });
</script>`;

export function runBrowserTests(
  code: string,
  functionName: string,
  tests: AlgoLensWorkspaceTestCase[],
  signal: AbortSignal
) {
  return new Promise<ExecutedTestResult[]>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    if (!/^[a-zA-Z_$][\w$]*$/.test(functionName)) {
      reject(new Error('Enter a valid JavaScript function name.'));
      return;
    }

    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'JavaScript test runner';
    frame.sandbox.add('allow-scripts');
    frame.srcdoc = runnerDocument;

    const channel = new MessageChannel();
    function cleanup() {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      channel.port1.close();
      channel.port2.close();
      frame.remove();
    }

    function abort() {
      cleanup();
      reject(signal.reason);
    }

    const timeout = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          'Tests stopped after 5 seconds. Check for an infinite loop or an unresolved promise.'
        )
      );
    }, 5000);

    signal.addEventListener('abort', abort, { once: true });
    channel.port1.onmessage = ({ data }: MessageEvent<RunnerReply>) => {
      cleanup();
      if (data && typeof data === 'object' && 'error' in data) {
        reject(new Error(data.error));
      } else if (
        data &&
        Array.isArray(data.results) &&
        data.results.length === tests.length &&
        data.results.every(
          (result, index) =>
            result?.description === tests[index].description &&
            typeof result.passed === 'boolean' &&
            typeof result.expected === 'string' &&
            (result.actual === undefined ||
              typeof result.actual === 'string') &&
            (result.error === undefined || typeof result.error === 'string')
        )
      ) {
        resolve(data.results);
      } else {
        reject(new Error('The test runner returned an invalid result.'));
      }
    };
    frame.onload = () => {
      frame.contentWindow?.postMessage({ code, functionName, tests }, '*', [
        channel.port2,
      ]);
    };
    document.body.append(frame);
  });
}
