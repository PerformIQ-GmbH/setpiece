import { create } from 'zustand';
import type { BoardData } from '@/components/editor/types';
import { demoStatusKey, type DemoStatus } from '@/lib/demo-fixture';

interface DemoState {
  /** Boards the visitor changed. Kept in memory only: a reload starts from the fictional example again. */
  boards: Record<string, BoardData>;
  status: Record<string, DemoStatus>;
  setBoard: (setPieceId: string, board: BoardData | null) => void;
  open: (setPieceId: string, playerId: string) => void;
  answer: (setPieceId: string, playerId: string, correct: boolean) => void;
  reset: () => void;
}

export const useDemoStore = create<DemoState>(set => ({
  boards: {},
  status: {},
  setBoard: (id, board) => set(state => {
    const { [id]: _previous, ...rest } = state.boards;
    return { boards: board ? { ...rest, [id]: board } : rest };
  }),
  open: (id, playerId) => set(state => {
    const key = demoStatusKey(id, playerId);
    return state.status[key] ? state : { status: { ...state.status, [key]: 'opened' } };
  }),
  answer: (id, playerId, correct) => set(state => ({
    status: { ...state.status, [demoStatusKey(id, playerId)]: correct ? 'passed' : 'needs_review' },
  })),
  reset: () => set({ boards: {}, status: {} }),
}));
