import type { Metadata } from 'next';
import AlgoLensPractice from './AlgoLensPractice';

export const metadata: Metadata = {
  title: 'AlgoLens | Jacob Stringfellow',
  description:
    'Generate personalized JavaScript algorithm challenges, examples, and hints on your device.',
};

export default function AlgoLensPage() {
  return <AlgoLensPractice />;
}
