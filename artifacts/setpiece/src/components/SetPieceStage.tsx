import { useId, useMemo } from 'react';
import { PitchLines } from '@/components/Pitch';
import type { Point, RolePositionSource } from '@/components/editor/types';
import { sceneAt, type PlaybackBoard } from '@/lib/setPiecePlayback';
import { buildPitchGeometry, FIFA_PITCH } from '@/utils/pitchGeometry';

// Three drawing units per metre, with three metres of grass around the field.
const UNIT = 3;
const PAD = 9;
const geometry = buildPitchGeometry({
  width: FIFA_PITCH.fieldWidth * UNIT + 2 * PAD, height: FIFA_PITCH.fieldLength / 2 * UNIT + 2 * PAD, pad: PAD, orientation: 'half',
});
const toPixel = geometry.percentToPixel;
const flat = (points: Point[]) => points.map(toPixel).map(point => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');

export interface StagePiece {
  roles: RolePositionSource[];
  assignments: { roleId: string; playerId: string }[];
  boardData: PlaybackBoard;
  focus: { x0: number; y0: number; x1: number; y1: number };
}

/** A set piece on the half pitch as plain SVG. Without a phase it shows the whole routine at a glance. */
export function SetPieceStage({ piece, players, stepIndex, progress = 0, label, className }: {
  piece: StagePiece;
  players: { id: string; shirtNumber: number }[];
  stepIndex?: number;
  progress?: number;
  label?: string;
  className?: string;
}) {
  const id = useId().replace(/:/g, '');
  const overview = stepIndex === undefined;
  const { roles, boardData: board, assignments, focus } = piece;
  const scene = sceneAt(board, roles, stepIndex ?? 0, progress);
  const earlier = useMemo(() => overview ? [] : board.steps.slice(0, stepIndex).flatMap((_, index) =>
    sceneAt(board, roles, index, 0).arrows.filter(arrow => !arrow.run)), [board, roles, stepIndex, overview]);
  const arrows = overview ? board.steps.flatMap((_, index) => sceneAt(board, roles, index, 0).arrows) : scene.arrows;
  const numbers = new Map(assignments.map(item => [item.roleId, players.find(player => player.id === item.playerId)?.shirtNumber]));
  const from = toPixel({ x: focus.x0, y: focus.y0 }), to = toPixel({ x: focus.x1, y: focus.y1 });
  const view = { x: from.x, y: from.y - PAD, width: to.x - from.x + PAD, height: to.y - from.y + PAD };

  return <svg viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} preserveAspectRatio="xMidYMin slice" className={className}
    {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
    <defs>
      <pattern id={`${id}-grass`} width="33" height="33" patternUnits="userSpaceOnUse" x={PAD} y={PAD}>
        <rect width="33" height="33" fill="#14593b" /><rect width="33" height="16.5" fill="#176343" />
      </pattern>
      {(['pass', 'run'] as const).map(kind => <marker key={kind} id={`${id}-${kind}`} viewBox="0 0 6 6" refX="4.6" refY="3" markerWidth="4.2" markerHeight="4.2" orient="auto">
        <path d="M0 0 6 3 0 6Z" fill={kind === 'pass' ? '#fff' : '#7ff0bb'} />
      </marker>)}
    </defs>
    <rect x={-geometry.width} y={-geometry.height} width={geometry.width * 3} height={geometry.height * 3} fill="#0e4730" />
    <rect x={geometry.boundary.x} y={geometry.boundary.y} width={geometry.boundary.width} height={geometry.boundary.height} fill={`url(#${id}-grass)`} />
    <PitchLines geometry={geometry} />
    {earlier.map(arrow => <polyline key={arrow.id} points={flat(arrow.path)} fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth=".8" strokeLinecap="round" />)}
    {arrows.map(arrow => <polyline key={arrow.id} points={flat(arrow.path)} fill="none" stroke={arrow.run ? '#7ff0bb' : '#fff'} strokeOpacity={arrow.run ? .95 : .9}
      strokeWidth={arrow.run ? 1.1 : 1.2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={arrow.run ? '2.6 2.4' : undefined} markerEnd={`url(#${id}-${arrow.run ? 'run' : 'pass'})`} />)}
    {scene.entities.filter(entity => entity.type !== 'ball').map(entity => {
      const { x, y } = toPixel(entity.position);
      const keeper = entity.type === 'goalkeeper';
      return <circle key={entity.id} cx={x} cy={y} r="3.5" fill={keeper ? '#f5c04a' : '#b3303a'} stroke={keeper ? '#fff1cc' : '#ffc9cc'} strokeWidth=".7" />;
    })}
    {scene.roles.map(role => {
      const { x, y } = toPixel(role.position);
      return <g key={role.id}>
        <circle cx={x} cy={y} r="4.3" fill="#071b14" stroke="#fff" strokeWidth=".9" />
        <text x={x} y={y + 1.55} textAnchor="middle" fontSize="4.5" fontWeight="700" fill="#fff" fontFamily="Inter, sans-serif">{numbers.get(role.id)}</text>
      </g>;
    })}
    {scene.entities.filter(entity => entity.type === 'ball').map(ball => {
      let { x, y } = toPixel(ball.position);
      if (overview) {
        // At rest the ball lies beside the taker, so the shirt number stays readable.
        const taker = scene.roles.map(role => toPixel(role.position)).find(point => Math.hypot(point.x - x, point.y - y) < 5);
        if (taker) { x = taker.x - 5.4; y = taker.y + 1.5; }
      }
      // A cross rises: the ball grows and its shadow falls behind.
      return <g key={ball.id}>
        <circle cx={x + .5 + ball.lift * 2.5} cy={y + .7 + ball.lift * 3.5} r="1.8" fill="#04150e" opacity=".45" />
        <circle cx={x} cy={y} r={2 + ball.lift * .8} fill="#fff" stroke="#071b14" strokeWidth=".6" />
      </g>;
    })}
  </svg>;
}
