import React from 'react';
import type { WebLLMEngine } from '../llm/types';
import type { AlgoLensSessionState } from './useAlgoLensSession';

export type ModelStatus = Pick<
  AlgoLensSessionState,
  'loadStatus' | 'error' | 'progressText' | 'progressValue'
>;

export function useWebLlmWorker(
  modelId: string,
  patchValues: (patch: Partial<ModelStatus>) => void,
  appendLog?: (message: string) => void,
  refreshDiagnostics?: () => void
) {
  const engineRef = React.useRef<WebLLMEngine | null>(null);
  const workerRef = React.useRef<Worker | null>(null);
  const loadRef = React.useRef<AbortController | null>(null);

  const unloadModel = React.useCallback(() => {
    loadRef.current?.abort();
    loadRef.current = null;
    engineRef.current = null;
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  React.useEffect(() => unloadModel, [unloadModel]);

  const loadModel = React.useCallback(async () => {
    unloadModel();
    refreshDiagnostics?.();
    appendLog?.(`Load requested for ${modelId}.`);

    let unsupported = '';
    if (!window.isSecureContext || !window.crossOriginIsolated) {
      unsupported =
        'Open AlgoLens directly on HTTPS or localhost to load the local model.';
    } else if (typeof Worker === 'undefined' || !('gpu' in navigator)) {
      unsupported =
        'This browser does not provide WebGPU and Worker support for the local model.';
    }

    if (unsupported) {
      patchValues({
        loadStatus: 'unsupported',
        error: unsupported,
        progressText: '',
        progressValue: 0,
      });
      return null;
    }

    const load = new AbortController();
    loadRef.current = load;
    patchValues({
      loadStatus: 'loading',
      error: '',
      progressText: 'Starting the local model…',
      progressValue: 0,
    });

    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');
      if (load.signal.aborted) return null;

      const worker = new Worker(
        new URL('../webllm.worker.ts', import.meta.url),
        {
          type: 'module',
        }
      );
      workerRef.current = worker;

      const workerFailure = new Promise<never>((_, reject) => {
        worker.addEventListener(
          'error',
          () => reject(new Error('The model worker could not start.')),
          { once: true }
        );
        worker.addEventListener(
          'messageerror',
          () =>
            reject(new Error('The model worker sent an unreadable message.')),
          { once: true }
        );
        load.signal.addEventListener(
          'abort',
          () => reject(load.signal.reason),
          { once: true }
        );
        timeout = setTimeout(
          () =>
            reject(
              new Error(
                'Loading the model timed out. Try again to resume the download.'
              )
            ),
          180_000
        );
      });

      const engine = await Promise.race([
        CreateWebWorkerMLCEngine(worker, modelId, {
          initProgressCallback: ({ progress, text }) => {
            if (!load.signal.aborted) {
              patchValues({
                progressText: text,
                progressValue: Math.round(progress * 100),
              });
              appendLog?.(text);
            }
          },
        }),
        workerFailure,
      ]);
      if (load.signal.aborted) return null;

      engineRef.current = engine as WebLLMEngine;
      patchValues({
        loadStatus: 'ready',
        progressText: 'Local model ready.',
        progressValue: 100,
      });
      return engineRef.current;
    } catch (caught) {
      if (load.signal.aborted) return null;
      unloadModel();
      const message = caught instanceof Error ? caught.message : String(caught);
      patchValues({
        loadStatus: 'error',
        error: message,
        progressText: '',
        progressValue: 0,
      });
      appendLog?.(`Load failed: ${message}`);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }, [appendLog, modelId, patchValues, refreshDiagnostics, unloadModel]);

  return { engineRef, workerRef, loadModel, unloadModel };
}
