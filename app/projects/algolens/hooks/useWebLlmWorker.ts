import React from 'react';
import type { WebLLMEngine } from '../llm/types';
import { supportsBrowserLLM } from '../generator';
import type { AlgoLensSessionState } from './useAlgoLensSession';

export function useWebLlmWorker(
  modelId: string,
  state: AlgoLensSessionState,
  patchValues: (patch: Partial<AlgoLensSessionState>) => void,
  appendLog: (message: string) => void,
  refreshDiagnostics: () => void,
) {
  const engineRef = React.useRef<WebLLMEngine | null>(null);
  const workerRef = React.useRef<Worker | null>(null);

  const unloadModel = React.useCallback(async () => {
    if (engineRef.current) {
      try {
        await engineRef.current.unload();
      } catch (e) {
        console.warn('Soft GPU unload exception:', e);
      }
      engineRef.current = null;
    }
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  const loadModel = React.useCallback(async () => {
    patchValues({
      error: '',
      problem: null,
    });
    refreshDiagnostics();
    appendLog(`Load requested for ${modelId}.`);

    if (engineRef.current) {
      try {
        appendLog('Unloading previous WebLLM engine model/GPU state...');
        await engineRef.current.unload();
      } catch (e) {
        console.warn('Soft GPU unload exception during reload:', e);
      }
      engineRef.current = null;
    }

    if (typeof Worker === 'undefined') {
      const message =
        'This browser does not support Web Workers, so WebLLM cannot start.';
      patchValues({
        loadStatus: 'unsupported',
        error: message,
        progressText: message,
      });
      appendLog('Stopped: Worker support is unavailable.');
      return;
    }

    if (!window.isSecureContext) {
      const message =
        'WebLLM requires a secure context (HTTPS or localhost). Open this page on localhost or HTTPS and try again.';
      patchValues({
        loadStatus: 'unsupported',
        error: message,
        progressText: message,
      });
      appendLog('Stopped: Page is not running in a secure context.');
      return;
    }

    if (!window.crossOriginIsolated) {
      const message =
        'WebLLM requires cross-origin isolation. Add Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp headers for this page and static assets.';
      patchValues({
        loadStatus: 'unsupported',
        error: message,
        progressText: message,
      });
      appendLog('Stopped: Page is not cross-origin isolated.');
      return;
    }

    if (!supportsBrowserLLM()) {
      const message =
        'This browser does not expose WebGPU, which WebLLM needs for local inference.';
      patchValues({
        loadStatus: 'unsupported',
        error: message,
        progressText: message,
      });
      appendLog('Stopped: WebGPU is not available in this browser.');
      return;
    }

    try {
      patchValues({
        loadStatus: 'loading',
        progressText: 'Starting WebLLM in this browser...',
        progressValue: 2,
      });
      appendLog('UI state updated; starting worker setup.');

      // Wait for paint
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      });

      patchValues({
        progressText: 'Starting WebLLM worker...',
        progressValue: 6,
      });

      const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');

      workerRef.current?.terminate();
      const worker = new Worker(
        new URL('../webllm.worker.ts', import.meta.url),
        {
          type: 'module',
        }
      );
      worker.addEventListener('error', (event) => {
        appendLog(`Worker error: ${event.message}`);
      });
      worker.addEventListener('messageerror', () => {
        appendLog(
          'Worker message error: browser could not deserialize a worker message.'
        );
      });
      workerRef.current = worker;
      appendLog('Worker created.');

      patchValues({
        progressText: 'Connecting the worker to WebGPU and preparing model cache...',
        progressValue: 10,
      });

      const engine = await CreateWebWorkerMLCEngine(worker, modelId, {
        initProgressCallback: (report) => {
          patchValues({
            progressText: report.text,
            progressValue: Math.max(10, Math.round(report.progress * 100)),
          });
          if (report.text) {
            appendLog(report.text);
          }
        },
      });

      engineRef.current = engine as WebLLMEngine;
      patchValues({
        loadStatus: 'ready',
        progressText: 'Local model ready. Generation now runs on this device.',
        progressValue: 100,
      });
      appendLog('Model ready.');
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : 'WebLLM failed to load the selected model.';
      patchValues({
        loadStatus: 'error',
        error: message,
        progressText: 'Model load failed. Try a smaller model or a WebGPU-capable browser.',
      });
      appendLog(`Load failed: ${message}`);
    }
  }, [modelId, patchValues, appendLog, refreshDiagnostics]);

  React.useEffect(() => {
    return () => {
      if (engineRef.current) {
        engineRef.current.unload().catch((e) => {
          console.warn('Soft GPU unload exception on hook unmount:', e);
        });
        engineRef.current = null;
      }
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  return {
    engineRef,
    workerRef,
    loadModel,
    unloadModel,
  };
}
