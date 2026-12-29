import { localText } from './frEditor.ts';

export interface RoleData {
  id: string;
  name: string;
  description?: string | null;
  coachingPoint?: string | null;
  startPosition?: { x?: number | null; y?: number | null } | null;
}

export interface AssignmentData {
  roleId: string;
  playerId: string;
  backupPlayerId?: string | null;
}

export interface PlayerData {
  id: string;
  firstName: string;
  lastName: string;
  shirtNumber?: number | null;
  status?: string | null;
}

export type Severity = 'green' | 'amber' | 'red';

export interface HealthIssue {
  severity: Severity;
  message: string;
  roleId?: string;
}

export function computeStructural(
  roles: RoleData[],
  assignments: AssignmentData[],
  players: PlayerData[],
): HealthIssue[] {
  const issues: HealthIssue[] = [];
  const playersById = new Map(players.map(p => [p.id, p]));

  for (const role of roles) {
    const assignment = assignments.find(a => a.roleId === role.id);
    if (!assignment) {
      issues.push({ severity: 'red', message: localText(`"${role.name}" hat noch keinen Spieler`, `« ${role.name} » n’a pas encore de joueur`), roleId: role.id });
      continue;
    }

    const player = playersById.get(assignment.playerId);
    if (!player) continue;

    const status = (player.status ?? '').toLowerCase();
    if (status === 'injured') {
      issues.push({ severity: 'red', message: localText(`"${role.name}" ist zugewiesen an ${player.firstName} ${player.lastName} (verletzt)`, `« ${role.name} » est attribué à ${player.firstName} ${player.lastName} (blessé)`), roleId: role.id });
      continue;
    }
    if (status === 'suspended') {
      issues.push({ severity: 'red', message: localText(`"${role.name}" ist zugewiesen an ${player.firstName} ${player.lastName} (gesperrt)`, `« ${role.name} » est attribué à ${player.firstName} ${player.lastName} (suspendu)`), roleId: role.id });
      continue;
    }
    if (status === 'inactive') {
      issues.push({ severity: 'amber', message: localText(`"${role.name}" ist zugewiesen an ${player.firstName} ${player.lastName} (inaktiv)`, `« ${role.name} » est attribué à ${player.firstName} ${player.lastName} (inactif)`), roleId: role.id });
    }
  }

  if (roles.length === 0) {
    issues.push({ severity: 'amber', message: localText('Füge die erste Rolle hinzu.', 'Ajoute le premier rôle.') });
  }

  return issues;
}

