import type { jsPDF } from 'jspdf';
import { localText } from '../lib/frEditor.ts';

export interface RoleAssignmentRow {
  role: string;
  player: string;
  backup: string;
}

export function drawRoleAssignments(pdf: jsPDF, title: string, variant: string, rows: RoleAssignmentRow[]) {
  const margin = 14;
  const width = pdf.internal.pageSize.getWidth() - margin * 2;
  const bottom = pdf.internal.pageSize.getHeight() - 17;
  const columns = [0, width * 0.4, width * 0.7, width];
  const lineHeight = 4.5;

  const startPage = () => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(20);
    pdf.setTextColor(24, 34, 29);
    pdf.text(localText('Rollenvergabe', 'Répartition des rôles'), margin, 21);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    const context: string[] = pdf.splitTextToSize([title, variant].filter(Boolean).join(' · '), width);
    pdf.text(context, margin, 29);
    const headerY = 30 + context.length * lineHeight;
    pdf.setFillColor(4, 94, 68);
    pdf.rect(margin, headerY, width, 9, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(255, 255, 255);
    [localText('Rolle', 'Rôle'), localText('Spieler', 'Joueur'), localText('Ersatz', 'Remplaçant')].forEach((label, i) => {
      pdf.text(label, margin + columns[i] + 3, headerY + 6);
    });
    return headerY + 9;
  };

  let y = startPage();
  rows.forEach((row, index) => {
    pdf.setFont('helvetica', 'normal');
    const cells = [row.role, row.player, row.backup].map((value, i): string[] =>
      pdf.splitTextToSize(value, columns[i + 1] - columns[i] - 6));
    const height = Math.max(...cells.map(lines => lines.length)) * lineHeight + 4;
    if (y + height > bottom) {
      pdf.addPage();
      y = startPage();
    }
    if (index % 2 === 0) {
      pdf.setFillColor(239, 245, 241);
      pdf.rect(margin, y, width, height, 'F');
    }
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(24, 34, 29);
    cells.forEach((lines, i) => pdf.text(lines, margin + columns[i] + 3, y + 5.5));
    y += height;
  });

  if (!rows.length) {
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(80, 89, 84);
    pdf.text(localText('Noch keine Rollen angelegt.', 'Aucun rôle pour le moment.'), margin + 3, y + 6);
  }
}
