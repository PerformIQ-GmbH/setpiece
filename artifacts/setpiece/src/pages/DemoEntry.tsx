import { Redirect } from 'wouter';
import { demoSetPiece, demoTeam } from '@/lib/demo-fixture';

/** The demo starts on the board itself. `replace` keeps the browser's back button working. */
export default function DemoEntry() {
  return <Redirect replace to={`/demo/teams/${demoTeam.id}/set-pieces/${demoSetPiece.id}/editor`} />;
}
