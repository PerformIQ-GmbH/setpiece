import { localText } from '../../lib/frEditor.ts';
import { loadBoardData } from './boardVariants.ts';

export type EditorTool =
  | 'select'
  | 'team_player'
  | 'opponent'
  | 'goalkeeper'
  | 'ball'
  | 'run_path'
  | 'curved_run'
  | 'pass_line'
  | 'curved_cross'
  | 'zone_circle'
  | 'zone_rect'
  | 'label'
  | 'erase';

export type AnnotationType =
  | 'run_path'
  | 'curved_run'
  | 'pass_line'
  | 'curved_cross'
  | 'zone_circle'
  | 'zone_rect'
  | 'label';

export type EditorMode = 'basic' | 'advanced';

export type PitchTheme = 'dark' | 'green' | 'light';

export interface Point {
  x: number;
  y: number;
}

export interface AnimationStep {
  id: string;
  label: string;
  sortOrder: number;
}

export interface Annotation {
  id: string;
  type: AnnotationType;
  points: Point[];
  color: string;
  strokeWidth: number;
  dashed: boolean;
  arrowhead: boolean;
  label?: string;
  layerOrder: number;
  radius?: number;
  width?: number;
  height?: number;
  linkedRoleId?: string;
  snappedStartRef?: string;
  snappedEndRef?: string;
  stepId?: string;
  ghost?: boolean;
}

/** One recorded matchday result of executing this set piece. */
export interface SetPieceOutcome {
  id: string;
  /** ISO timestamp of when it was recorded. */
  at: string;
  /** For defensive set pieces «goal» and «chance» are conceded, «none» is defended. */
  result: 'goal' | 'chance' | 'none';
  /** Absent on results recorded before 30.12.2026. */
  matchdayId?: string;
  /** Copied from the matchday, so the result keeps them when the matchday is deleted. */
  opponent?: string | null;
  matchDate?: string | null;
}

export type StepPositions = Record<string, Record<string, Point>>;

export interface VariantRoleTask {
  description?: string;
  coachingPoint?: string;
}

export interface BoardVariant {
  id: string;
  name: string;
  recognitionCue: string;
  teamSignal: string;
  roleTasks: Record<string, VariantRoleTask>;
  annotations: Annotation[];
  entities: EntityMarker[];
  steps: AnimationStep[];
  stepPositions: StepPositions;
  entityStepPositions: StepPositions;
  [key: string]: unknown;
}

export interface RolePositionSource {
  id: string;
  startPosition?: { x?: number | null; y?: number | null } | null;
  position?: Point | null;
}

export interface BoardData {
  schemaVersion?: 2;
  activeVariantId?: string;
  defaultVariantId?: string;
  variants?: BoardVariant[];
  requiredVariantIds?: string[];
  annotations: Annotation[];
  entities: EntityMarker[];
  steps?: AnimationStep[];
  stepPositions?: Record<string, Record<string, Point>>;
  entityStepPositions?: StepPositions;
  /** Season log of goals/chances produced by this routine. */
  outcomes?: SetPieceOutcome[];
  [key: string]: unknown;
}

export interface VariantBoardData extends BoardData {
  schemaVersion: 2;
  activeVariantId: string;
  defaultVariantId: string;
  variants: BoardVariant[];
  requiredVariantIds: string[];
  steps: AnimationStep[];
  stepPositions: StepPositions;
  entityStepPositions: StepPositions;
}

export function readOutcomes(boardData: unknown): SetPieceOutcome[] {
  const raw = (boardData as { outcomes?: unknown } | null | undefined)?.outcomes;
  if (!Array.isArray(raw)) return [];
  return raw.filter((o): o is SetPieceOutcome =>
    !!o && typeof o === 'object' &&
    typeof (o as SetPieceOutcome).id === 'string' &&
    ['goal', 'chance', 'none'].includes((o as SetPieceOutcome).result)
  );
}

export interface EntityMarker {
  id: string;
  type: 'opponent' | 'goalkeeper' | 'ball';
  position: Point;
  label?: string;
  shirtNumber?: number;
}

export const ANNOTATION_COLORS = [
  '#ffffff',
  '#10b981',
  '#ef4444',
  '#3b82f6',
  '#f59e0b',
  '#a855f7',
  '#ec4899',
  '#06b6d4',
];

export const DEFAULT_STROKE_WIDTH = 2.5;

export const BASIC_TOOLS: EditorTool[] = [
  'select', 'team_player', 'opponent', 'ball',
  'run_path', 'pass_line',
];

export const ADVANCED_TOOLS: EditorTool[] = [
  'goalkeeper', 'curved_run', 'curved_cross',
  'zone_circle', 'zone_rect', 'label', 'erase',
];

export const ACTION_SEMANTICS: Record<string, { label: string; description: string; style: string }> = {
  run_path: { label: localText('Laufweg', 'Course'), description: localText('Die gestrichelte Linie zeigt den Laufweg.', 'Le trait en pointillés indique la course.'), style: 'dashed' },
  curved_run: { label: localText('Gebogener Lauf', 'Course en courbe'), description: localText('Die gestrichelte Kurve zeigt den Laufweg.', 'La courbe en pointillés indique la course.'), style: 'dashed' },
  pass_line: { label: localText('Pass', 'Passe'), description: localText('Die durchgezogene Linie zeigt den Pass.', 'Le trait plein indique la passe.'), style: 'solid' },
  curved_cross: { label: localText('Flanke', 'Centre'), description: localText('Die durchgezogene Kurve zeigt die Flanke.', 'La courbe en trait plein indique le centre.'), style: 'solid' },
};

export function createDefaultStep(): AnimationStep {
  return { id: crypto.randomUUID(), label: localText('Phase 1', 'Étape 1'), sortOrder: 0 };
}

export function migrateLegacyBoardData(bd: Partial<BoardData>): BoardData {
  return loadBoardData(bd);
}

export interface PitchThemeColors {
  background: string;
  field: string;
  lines: string;
  lineAlpha: number;
  stripeAlpha: number;
  watermark: string;
  watermarkAlpha: number;
}

export const PITCH_THEMES: Record<PitchTheme, PitchThemeColors> = {
  dark: {
    background: '#0c1a12',
    field: '#0a4d2e',
    lines: '#ffffff',
    lineAlpha: 0.55,
    stripeAlpha: 0.04,
    watermark: '#ffffff',
    watermarkAlpha: 0.06,
  },
  green: {
    background: '#1a3a24',
    field: '#2d7a4f',
    lines: '#ffffff',
    lineAlpha: 0.7,
    stripeAlpha: 0.06,
    watermark: '#ffffff',
    watermarkAlpha: 0.05,
  },
  light: {
    background: '#f5f7f5',
    field: '#e8f0e8',
    lines: '#1a1a1a',
    lineAlpha: 0.85,
    stripeAlpha: 0.03,
    watermark: '#1a1a1a',
    watermarkAlpha: 0.06,
  },
};

export interface CornerPitchThemeColors {
  background: string;
  field: string;
  lines: string;
  lineWidth: number;
  thinLine: number;
  guideColor: string;
}

export const CORNER_PITCH_THEMES: Record<PitchTheme, CornerPitchThemeColors> = {
  dark: {
    background: '#0c1a12',
    field: '#0a4d2e',
    lines: '#ffffff',
    lineWidth: 1.8,
    thinLine: 1.2,
    guideColor: '#888888',
  },
  green: {
    background: '#1a3a24',
    field: '#2d7a4f',
    lines: '#ffffff',
    lineWidth: 1.8,
    thinLine: 1.2,
    guideColor: '#aaaaaa',
  },
  light: {
    background: '#f5f7f5',
    field: '#e8f0e8',
    lines: '#1a1a1a',
    lineWidth: 1.8,
    thinLine: 1.2,
    guideColor: '#b0b0b0',
  },
};
