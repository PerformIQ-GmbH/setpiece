type Point = { x: number; y: number };

const half = (depth: number, goalLine: (metres: number) => number, prefix: string) => {
  const y = (metres: number) => goalLine(metres / depth);
  return {
    [`${prefix}_corner_left`]: { x: 0, y: y(0) }, [`${prefix}_corner_right`]: { x: 1, y: y(0) },
    [`${prefix}_penalty_area_goal_line_left`]: { x: 0.204, y: y(0) }, [`${prefix}_penalty_area_goal_line_right`]: { x: 0.796, y: y(0) },
    [`${prefix}_penalty_area_front_left`]: { x: 0.204, y: y(16.5) }, [`${prefix}_penalty_area_front_right`]: { x: 0.796, y: y(16.5) },
    [`${prefix}_goal_area_goal_line_left`]: { x: 0.365, y: y(0) }, [`${prefix}_goal_area_goal_line_right`]: { x: 0.635, y: y(0) },
    [`${prefix}_goal_area_front_left`]: { x: 0.365, y: y(5.5) }, [`${prefix}_goal_area_front_right`]: { x: 0.635, y: y(5.5) },
  };
};

/** Pitch coordinates (0..1) of line intersections that a sketch can show. */
export const pitchLandmarks = (fullPitch: boolean): Record<string, Point> => fullPitch
  ? { ...half(105, (y) => y, "top"), ...half(105, (y) => 1 - y, "bottom"), halfway_left: { x: 0, y: 0.5 }, halfway_right: { x: 1, y: 0.5 } }
  : { ...half(52.5, (y) => y, "top"), halfway_left: { x: 0, y: 1 }, halfway_right: { x: 1, y: 1 } };

function solve(matrix: number[][], vector: number[]) {
  const rows = matrix.map((row, i) => [...row, vector[i]]);
  for (let column = 0; column < rows.length; column++) {
    const pivot = rows.slice(column).reduce((best, row, i) => Math.abs(row[column]) > Math.abs(rows[best][column]) ? column + i : best, column);
    if (Math.abs(rows[pivot][column]) < 1e-9) return null;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    for (let i = 0; i < rows.length; i++) {
      if (i === column) continue;
      const factor = rows[i][column] / rows[column][column];
      rows[i] = rows[i].map((value, j) => value - factor * rows[column][j]);
    }
  }
  return rows.map((row, i) => row[rows.length] / row[i]);
}

type Pair = { image: Point; pitch: Point };
const clamp = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Maps image to pitch coordinates from recognized pitch lines, or null when they do not define a mapping. */
export function imageToPitch(landmarks: { name: string; x: number; y: number }[], fullPitch: boolean): ((point: Point) => Point) | null {
  const known = pitchLandmarks(fullPitch);
  const hasBox = (end: string) => landmarks.some(({ name }) => name.startsWith(end) && name.includes("_area_"));
  const pairs: Pair[] = landmarks.flatMap(({ name, x, y }) => {
    const corner = /^(top|bottom)(_corner)_(left|right)$/.exec(name);
    // A closing line without a penalty area is the halfway line of a sketch that shows only one half.
    const resolved = fullPitch && corner && !hasBox(corner[1]) && hasBox(corner[1] === "top" ? "bottom" : "top") ? `halfway_${corner[3]}` : name;
    return Object.hasOwn(known, resolved) ? [{ image: { x, y }, pitch: known[resolved] }] : [];
  });
  if (pairs.length < 4) return null;
  const equations = pairs.flatMap(({ image: { x, y }, pitch }) => [
    { row: [x, y, 1, 0, 0, 0, -x * pitch.x, -y * pitch.x], value: pitch.x },
    { row: [0, 0, 0, x, y, 1, -x * pitch.y, -y * pitch.y], value: pitch.y },
  ]);
  const h = solve(
    Array.from({ length: 8 }, (_, i) => Array.from({ length: 8 }, (_, j) => equations.reduce((sum, { row }) => sum + row[i] * row[j], 0))),
    Array.from({ length: 8 }, (_, i) => equations.reduce((sum, { row, value }) => sum + row[i] * value, 0)),
  );
  if (!h) return null;
  const scale = ({ x, y }: Point) => h[6] * x + h[7] * y + 1;
  // A folded mapping means that the lines were read wrongly.
  if (pairs.some(({ image }) => scale(image) <= 0.05)) return null;
  const project = (point: Point) => ({
    x: (h[0] * point.x + h[1] * point.y + h[2]) / scale(point),
    y: (h[3] * point.x + h[4] * point.y + h[5]) / scale(point),
  });
  const offsets = pairs.map(({ image, pitch }) => {
    const { x, y } = project(image);
    return { image, x: pitch.x - x, y: pitch.y - y };
  });
  const meters = fullPitch ? 105 : 52.5;
  const meanOffset = offsets.reduce((sum, { x, y }) => sum + Math.hypot(x * 68, y * meters), 0) / offsets.length;
// Even rough sketches stay within a few metres on average; more means that lines were mixed up.
  if (meanOffset > 6) return null;
  return (point) => {
    const { x, y } = project(point);
    // Hand-drawn pitches are not to scale: pull each point along with the lines closest to it.
    const near = offsets.map((offset) => ({ ...offset, weight: 1 / (Math.hypot(offset.image.x - point.x, offset.image.y - point.y) + 0.001) ** 2 }));
    const total = near.reduce((sum, { weight }) => sum + weight, 0);
    return {
      x: clamp(x + near.reduce((sum, offset) => sum + offset.x * offset.weight, 0) / total),
      y: clamp(y + near.reduce((sum, offset) => sum + offset.y * offset.weight, 0) / total),
    };
  };
}
