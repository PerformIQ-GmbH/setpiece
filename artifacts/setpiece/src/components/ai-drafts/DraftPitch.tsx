import { useId } from 'react';
import type { AiDraft, AiDraftPoint } from '@/lib/aiDraft';
import { localText } from '@/lib/frEditor';
import { arcToSvgPath, buildPitchGeometry, pitchOrientationForCategory } from '@/utils/pitchGeometry';

const width = 420;
const heights = { half: 328, full: 636 };
const pitches = {
  half: buildPitchGeometry({ width, height: heights.half, orientation: 'half', pad: 12 }),
  full: buildPitchGeometry({ width, height: heights.full, orientation: 'full', pad: 12 }),
};

export function DraftPitch({ draft, stepIndex, markedArrows }: {
  draft: AiDraft;
  stepIndex: number;
  markedArrows: string[];
}) {
  const markerId = useId();
  const orientation = pitchOrientationForCategory(draft.category);
  const height = heights[orientation];
  const pitch = pitches[orientation];
  const point = ({ x, y }: AiDraftPoint) => pitch.percentToPixel({ x: x * 100, y: y * 100 });
  const step = draft.steps[stepIndex];
  // A phase may override only the markers it moves. Carry the previous state forward.
  const positions: Record<string, AiDraftPoint> = Object.create(null);
  draft.steps.slice(0, stepIndex + 1).forEach((phase, index) => {
    Object.assign(positions, phase.positions);
    if (index < stepIndex) {
      for (const arrow of phase.arrows) {
        if (arrow.kind === 'run' && arrow.roleId) positions[arrow.roleId] = arrow.to;
      }
    }
  });
  const ball = point(positions.ball ?? draft.ball);

  return (
    <figure className="min-w-0 space-y-2">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${orientation === 'half' ? localText('Halbfeld', 'Demi-terrain') : localText('Ganzes Feld', 'Terrain entier')}, ${step.label}, ${draft.roles.length} ${localText('eigene Spieler und', 'joueurs de l’équipe et')} ${draft.opponents.length} ${localText('Gegner', 'adversaires')}`}
        className="mx-auto block w-full max-w-md rounded-lg border border-white/15 bg-[#0d3229]">
        <defs>
          <marker id={`${markerId}-pass`} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0 0 L6 3 L0 6 Z" fill="#f8fafc" />
          </marker>
          <marker id={`${markerId}-run`} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0 0 L6 3 L0 6 Z" fill="#67e8f9" />
          </marker>
          <marker id={`${markerId}-marked`} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0 0 L8 4 L0 8 Z" fill="#fde68a" />
          </marker>
        </defs>
        <rect {...pitch.boundary} fill="#154a37" />
        <g fill="none" stroke="#a7c9b9" strokeWidth="1.4">
          {[pitch.boundary, ...pitch.goals, ...pitch.goalAreas, ...pitch.penaltyAreas].map((rect, index) => <rect key={index} {...rect} />)}
          {[...pitch.cornerArcs, ...pitch.penaltyArcs, ...pitch.centerArcs].map((arc, index) => <path key={index} d={arcToSvgPath(arc)} />)}
          {orientation === 'full' && <line {...pitch.halfwayLine} />}
          {pitch.centerCircle && <circle {...pitch.centerCircle} />}
          {pitch.penaltySpots.map((spot, index) => <circle key={index} cx={spot.x} cy={spot.y} r="1" fill="#a7c9b9" />)}
        </g>
        <g>
          {step.arrows.map(arrow => {
            const from = point(arrow.from);
            const to = point(arrow.to);
            const markedIndex = markedArrows.indexOf(arrow.id);
            const marked = markedIndex > -1;
            const color = marked ? '#fde68a' : arrow.kind === 'run' ? '#67e8f9' : '#f8fafc';
            const number = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - 9 };
            return (
              <g key={arrow.id}>
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={color} strokeWidth={marked ? 3.2 : 2.2}
                  strokeDasharray={arrow.kind === 'run' ? '7 5' : undefined} markerEnd={`url(#${markerId}-${marked ? 'marked' : arrow.kind})`} />
                {marked && <>
                  <circle cx={number.x} cy={number.y} r="8" fill="#fde68a" />
                  <text x={number.x} y={number.y} textAnchor="middle" dominantBaseline="central" fontSize="10" fontWeight="700" fill="#342714">{markedIndex + 1}</text>
                </>}
              </g>
            );
          })}
        </g>
        {draft.opponents.map((opponent, index) => {
          const position = point(positions[opponent.id] ?? opponent.position);
          return <g key={opponent.id}>
            <circle cx={position.x} cy={position.y} r="8.8" fill="#962f3f" stroke="#fecdd3" strokeWidth="1.2" />
            <text x={position.x} y={position.y} textAnchor="middle" dominantBaseline="central" fontSize="8" fontWeight="700" fill="white">A{index + 1}</text>
          </g>;
        })}
        {draft.roles.map((role, index) => {
          const position = point(positions[role.id] ?? role.position);
          return <g key={role.id}>
            <circle cx={position.x} cy={position.y} r="9.6" fill="#102b4b" stroke="#7dd3fc" strokeWidth="1.5" />
            <text x={position.x} y={position.y} textAnchor="middle" dominantBaseline="central" fontSize="9" fontWeight="700" fill="white">{index + 1}</text>
          </g>;
        })}
        <circle cx={ball.x} cy={ball.y} r="5" fill="white" stroke="#19222c" strokeWidth="1.4" />
      </svg>
      <figcaption className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span><span className="text-sky-300">●</span> {localText('Eigene', 'Équipe')}</span>
        <span><span className="text-rose-300">●</span> {localText('Gegner', 'Adversaires')}</span>
        <span><span className="text-foreground">●</span> {localText('Ball', 'Ballon')}</span>
        <span><span className="text-foreground">━</span> {localText('Pass', 'Passe')}</span>
        <span><span className="text-cyan-200">╍</span> {localText('Laufweg', 'Course')}</span>
        {!!markedArrows.length && <span><span className="text-amber-200">●</span> {localText('Unklarer Pfeil', 'Flèche à vérifier')}</span>}
      </figcaption>
    </figure>
  );
}
