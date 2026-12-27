import React from 'react';
import type { AlgorithmId, Difficulty } from '../algorithms';
import type { ProblemTestCase } from '../domain/types';
import {
  defaultModelId,
  type GeneratedProblem,
} from '../generator';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'unsupported' | 'error';
export type GenerateStatus = 'idle' | 'generating' | 'complete' | 'error';
export type TestsStatus = 'idle' | 'generating' | 'ready' | 'running' | 'error';
export type HintStatus = 'idle' | 'generating' | 'error';
export type AnswerStatus = 'idle' | 'generating' | 'error';

export type RuntimeDiagnostics = {
  webGpu: boolean;
  secureContext: boolean;
  crossOriginIsolated: boolean;
  worker: boolean;
};

export type AlgoLensSessionState = {
  topic: string;
  algorithmId: AlgorithmId;
  difficulty: Difficulty;
  modelId: string;
  loadStatus: LoadStatus;
  generateStatus: GenerateStatus;
  progressText: string;
  progressValue: number;
  error: string;
  problem: GeneratedProblem | null;
  diagnostics: RuntimeDiagnostics;
  runtimeLog: string[];
  solutionCode: string;
  userSolutionCode: string;
  testCases: ProblemTestCase[];
  testsStatus: TestsStatus;
  testsError: string;
  testGenerationAttempt: number;
  hintStatus: HintStatus;
  answerStatus: AnswerStatus;
  allHints: string[];
  visibleHintCount: number;
  answerText: string;
};

const defaultDiagnostics: RuntimeDiagnostics = {
  webGpu: false,
  secureContext: false,
  crossOriginIsolated: false,
  worker: false,
};

const initialState: AlgoLensSessionState = {
  topic: 'music',
  algorithmId: 'sliding-window',
  difficulty: 'beginner',
  modelId: defaultModelId,
  loadStatus: 'idle',
  generateStatus: 'idle',
  progressText: 'Model not loaded yet.',
  progressValue: 0,
  error: '',
  problem: null,
  diagnostics: defaultDiagnostics,
  runtimeLog: ['Waiting for model load.'],
  solutionCode: '',
  userSolutionCode: '',
  testCases: [],
  testsStatus: 'idle',
  testsError: '',
  testGenerationAttempt: 0,
  hintStatus: 'idle',
  answerStatus: 'idle',
  allHints: [],
  visibleHintCount: 0,
  answerText: '',
};

type SessionAction =
  | {
      type: 'set';
      key: keyof AlgoLensSessionState;
      value: AlgoLensSessionState[keyof AlgoLensSessionState];
    }
  | {
      type: 'update';
      key: keyof AlgoLensSessionState;
      updater: (value: unknown) => unknown;
    }
  | {
      type: 'patch';
      patch: Partial<AlgoLensSessionState>;
    }
  | {
      type: 'appendLog';
      message: string;
    }
  | {
      type: 'incrementTestGenerationAttempt';
    };

function reducer(state: AlgoLensSessionState, action: SessionAction) {
  switch (action.type) {
    case 'set': {
      if (Object.is(state[action.key], action.value)) {
        return state;
      }

      return {
        ...state,
        [action.key]: action.value,
      };
    }
    case 'update': {
      const nextValue = action.updater(state[action.key]);
      if (Object.is(state[action.key], nextValue)) {
        return state;
      }

      return {
        ...state,
        [action.key]: nextValue,
      };
    }
    case 'patch': {
      let changed = false;
      const nextState = { ...state } as AlgoLensSessionState;

      for (const [rawKey, value] of Object.entries(action.patch)) {
        const key = rawKey as keyof AlgoLensSessionState;
        if (Object.is(state[key], value)) {
          continue;
        }

        changed = true;
        (nextState as Record<string, unknown>)[key] = value;
      }

      return changed ? nextState : state;
    }
    case 'appendLog': {
      const timestamp = new Date().toLocaleTimeString();
      return {
        ...state,
        runtimeLog: [`${timestamp} - ${action.message}`, ...state.runtimeLog].slice(
          0,
          8,
        ),
      };
    }
    case 'incrementTestGenerationAttempt':
      return {
        ...state,
        testGenerationAttempt: state.testGenerationAttempt + 1,
      };
    default:
      return state;
  }
}

export function useAlgoLensSession() {
  const [state, dispatch] = React.useReducer(reducer, initialState);

  const setValue = React.useCallback(
    <K extends keyof AlgoLensSessionState>(
      key: K,
      value: AlgoLensSessionState[K],
    ) => {
      dispatch({
        type: 'set',
        key,
        value,
      });
    },
    [],
  );

  const updateValue = React.useCallback(
    <K extends keyof AlgoLensSessionState>(
      key: K,
      updater: (value: AlgoLensSessionState[K]) => AlgoLensSessionState[K],
    ) => {
      dispatch({
        type: 'update',
        key,
        updater: updater as (value: unknown) => unknown,
      });
    },
    [],
  );

  const patchValues = React.useCallback((patch: Partial<AlgoLensSessionState>) => {
    dispatch({ type: 'patch', patch });
  }, []);

  const appendLog = React.useCallback((message: string) => {
    dispatch({ type: 'appendLog', message });
  }, []);

  const incrementTestGenerationAttempt = React.useCallback(() => {
    dispatch({ type: 'incrementTestGenerationAttempt' });
  }, []);

  return {
    state,
    setValue,
    updateValue,
    patchValues,
    appendLog,
    incrementTestGenerationAttempt,
  };
}
