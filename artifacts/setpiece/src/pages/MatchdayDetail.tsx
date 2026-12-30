import { localText } from '@/lib/frEditor';
import { DATE_LOCALE } from '@/lib/i18n';
import { categoryLabel } from '@/lib/templateLabels';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CoachLayout } from '@/components/Layout';
import { usePdfGate } from '@/components/PlanNotice';
import { useRoute, Link } from 'wouter';
import { useGetTeam, useGetMatchday, useListMatchdays, useListSetPieces, useListPlayers, useAddSetPieceToMatchday, useRemoveSetPieceFromMatchday, useCreateShareLink, useListShareLinks, getSetPiece } from '@workspace/api-client-react';
import type { Player, ShareLink, CreateShareLinkBody, RoleAssignment, SetPieceDetail } from '@workspace/api-client-react';
import { getListSetPieceCollectionsQueryKey, useListSetPieceCollections } from '@workspace/api-client-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { StatusBadge } from '@/components/StatusBadge';
import { PlaybookSelect } from '@/components/PlaybookSelect';
import { Pitch } from '@/components/Pitch';
import { pitchOrientationForCategory } from '@/utils/pitchGeometry';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { HelpCircle, Plus, Trash2, Share2, QrCode, ArrowLeft, LayoutDashboard, Copy, Check, Clock, Users, FileDown, Loader2, Pencil, CheckCircle2, AlertTriangle, CircleDashed } from 'lucide-react';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import type { jsPDF as JsPDFType } from 'jspdf';
import { MatchdayAbsences } from '@/components/MatchdayAbsences';
import { MatchdayAssistant } from '@/components/MatchdayAssistant';
import { TutorialOverlay } from '@/components/editor/TutorialOverlay';
import { MATCHDAY_TOUR, useGuidedTour } from '@/components/editor/guidedTours';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { SheetFormat } from '@/utils/lockerSheetPdf';
import { MatchdayEditDialog } from '@/components/MatchdayEditDialog';
import { MatchdayMarking } from '@/components/MatchdayMarking';
import { MatchdaySquadSection } from '@/components/MatchdaySquadSection';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { describeError } from '@/lib/apiErrors';
import { describeShareError, findSameLink, isLinkValid, isReleased, releasedContent, resolvePrintLink } from '@/lib/matchdayPack';
import { ShareLinkList } from '@/components/ShareLinkList';
import { OutcomeButtons, RecordTable } from '@/components/OutcomeLog';
import { useRecordOutcome } from '@/hooks/useRecordOutcome';
import { absenceReason } from '@/lib/absences';
import { matchRecord, opponentKey } from '@/lib/outcomes';
import { sideOf } from '@/lib/templateFilters';

const NOT_RELEASED = localText("Noch nicht für Spieler freigegeben", "Pas encore partagé avec les joueurs");

export default function MatchdayDetail() {
  const [, params] = useRoute('/teams/:teamId/matchdays/:matchdayId');
  const teamId = params?.teamId || '';
  const matchdayId = params?.matchdayId || '';
  const { data: team } = useGetTeam(teamId);
  const { data: matchday, refetch } = useGetMatchday(teamId, matchdayId);
  const { data: allSetPieces } = useListSetPieces(teamId);
  const { data: matchdays } = useListMatchdays(teamId);
  const outcomeLog = useRecordOutcome(teamId);
  const { data: players } = useListPlayers(teamId);
  const { data: shareLinks, refetch: refetchShareLinks } = useListShareLinks(teamId);
  const queryClient = useQueryClient();
  const addToMatchday = useAddSetPieceToMatchday();
  const removeFromMatchday = useRemoveSetPieceFromMatchday();
  const createShareLink = useCreateShareLink();
  const { toast } = useToast();

  const [addOpen, setAddOpen] = useState(false);
  const [collectionId, setCollectionId] = useState('');
  const { data: collections } = useListSetPieceCollections(teamId, {
    query: { queryKey: getListSetPieceCollectionsQueryKey(teamId), enabled: addOpen },
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [exportingPDF, setExportingPDF] = useState(false);
  const tour = useGuidedTour(MATCHDAY_TOUR, !!matchday && !!players);

  // Squad selection lifted to the page so the Squad section and the
  // Matchday Assistant share one source of truth. We hydrate it from the
  // matchday's persisted squad whenever it changes (e.g. after a save).
  const [starterIds, setStarterIds] = useState<Set<string>>(new Set());
  const [benchIds, setBenchIds] = useState<Set<string>>(new Set());
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!matchday) return;
    // Reload squad state when we navigate to a different matchday or when
    // the persisted squad changes (e.g. just after we saved it).
    const persistedKey = JSON.stringify({
      id: matchday.id,
      starters: matchday.squad?.starters,
      bench: matchday.squad?.bench,
    });
    if (persistedKey === hydratedFor) return;
    setStarterIds(new Set(matchday.squad?.starters ?? []));
    setBenchIds(new Set(matchday.squad?.bench ?? []));
    setHydratedFor(persistedKey);
  }, [matchday, hydratedFor]);

  // Fetch full details (roles + assignments + board positions) for each set
  // piece in the pack so we can derive completeness status and render the
  // compact list rows. Derived from existing endpoints — no new backend.
  const [detailMap, setDetailMap] = useState<Map<string, SetPieceDetail>>(new Map());
  const [detailsLoading, setDetailsLoading] = useState(false);
  const pieceIdsKey = (matchday?.setPieces ?? []).map(sp => sp.id).join(',');
  const [appliedCount, setAppliedCount] = useState(0);

  useEffect(() => {
    const pieces = matchday?.setPieces ?? [];
    if (pieces.length === 0) {
      setDetailMap(new Map());
      setDetailsLoading(false);
      return;
    }
    let cancelled = false;
    setDetailsLoading(true);
    (async () => {
      const results = await Promise.allSettled(pieces.map(sp => getSetPiece(teamId, sp.id)));
      if (cancelled) return;
      const map = new Map<string, SetPieceDetail>();
      results.forEach((result, idx) => {
        if (result.status === 'fulfilled') map.set(pieces[idx].id, result.value);
      });
      setDetailMap(map);
      setDetailsLoading(false);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, pieceIdsKey, appliedCount]);

  // QR-Code zum gültigen Spielerlink. Ohne Link entsteht das PDF ohne QR-Code,
  // und die Meldung sagt weshalb. Ein QR-Code zur Startseite hilft keinem Spieler.
  const makeMatchdayQr = async (QRCode: { toDataURL: (text: string, opts: object) => Promise<string> }) => {
    let link;
    try {
      // Frisch laden: ein zwischengespeicherter Link kann inzwischen widerrufen sein.
      const { data: links } = await refetchShareLinks({ throwOnError: true });
      link = await resolvePrintLink(links ?? [], matchdayId, async () => {
        const created = await createShareLink.mutateAsync({ teamId, data: { matchdayScope: matchdayId } });
        refetchShareLinks();
        return created;
      });
    } catch (err) {
      return { shareUrl: null, qrDataUrl: null, notice: { title: localText("PDF ohne QR-Code erstellt", "PDF créé sans code QR"), description: describeShareError(err), variant: 'destructive' as const } };
    }
    const shareUrl = `${window.location.origin}${import.meta.env.BASE_URL}p/${link.token}`;
    const notice = link.expiresAt
      ? { title: localText("QR-Code ist befristet", "Code QR à durée limitée"), description: `Der gedruckte QR-Code funktioniert bis ${new Date(link.expiresAt).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })}.` }
      : null;
    const qrDataUrl = await QRCode.toDataURL(shareUrl, {
      width: 600,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0b1f12', light: '#ffffff' },
    });
    return { shareUrl, qrDataUrl, notice };
  };

  const pdfLocked = usePdfGate(team);

  const handleExportLockerSheet = async (format: SheetFormat) => {
    if (!matchday || pdfLocked()) return;
    setExportingPDF(true);
    try {
      const [jsPDFMod, { renderSetPieceSteps }, QRCodeMod, { buildLockerSheet, phaseCanvasSize }, { loadBoardData }] = await Promise.all([
        import('jspdf'),
        import('@/utils/offscreenPitchRenderer'),
        import('qrcode'),
        import('@/utils/lockerSheetPdf'),
        import('@/components/editor/boardVariants'),
      ]);
      const jsPDF = jsPDFMod.default;
      const QRCode = QRCodeMod.default ?? QRCodeMod;
      const { qrDataUrl, notice } = await makeMatchdayQr(QRCode);
      const pieces = matchday.setPieces || [];
      const details = await Promise.allSettled(pieces.map(sp => getSetPiece(teamId, sp.id)));
      const playerList = (players || []).map((p: Player) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, shirtNumber: p.shirtNumber }));

      const sheetPieces = pieces.map((sp, idx) => {
        const detail = details[idx].status === 'fulfilled' ? details[idx].value : null;
        const assignments = (detail?.assignments || []).map((a: RoleAssignment) => ({ roleId: a.roleId, playerId: a.playerId }));
        const released = releasedContent(detail ?? sp, detail?.roles ?? []);
        if (!released) {
          return { title: sp.title, category: sp.category, variants: [{ name: '', note: NOT_RELEASED, phases: [] }] };
        }
        const { title, boardData, roles } = released;
        const hasBoard = Object.keys(boardData).length > 0;
        // Eine Kachel pro Variante; kleinere Leinwand hält Nummern im Raster lesbar.
        // Einmal migrieren und dieses Brett weitergeben: ältere Bretter ohne
        // Varianten erhielten sonst bei jedem Laden neue Varianten-IDs.
        const board = hasBoard ? loadBoardData(boardData, roles) : null;
        const variants = board?.variants ?? [];
        return {
          title,
          category: sp.category,
          variants: variants.map(v => ({
            name: variants.length > 1 ? v.name : '',
            recognition: v.recognitionCue,
            signal: v.teamSignal,
            phases: renderSetPieceSteps({
              boardData: board!, variantId: v.id, roles, assignments, players: playerList,
              category: sp.category, ...phaseCanvasSize(sp.category), showNames: false,
            }).map(ph => ({ ...ph, label: ph.stepLabel })),
          })),
        };
      });

      const takerLabels = (ids?: string[]) => (ids ?? []).flatMap(id => {
        const p = (players || []).find((pl: Player) => pl.id === id);
        return p ? [p.shirtNumber != null ? `#${p.shirtNumber}` : p.lastName] : [];
      });
      const pdf = new jsPDF({ orientation: 'l', unit: 'mm', format });
      const dateLabel = matchday.date
        ? new Date(matchday.date).toLocaleDateString('de-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        : null;
      buildLockerSheet(pdf, format, {
        teamName: team?.name || localText("Team", "Équipe"),
        matchTitle: matchday.title || '',
        opponent: matchday.opponent,
        dateLabel,
        qrDataUrl,
        pieces: sheetPieces,
        takers: {
          penalty: takerLabels(matchday.squad?.takers?.penalty),
          directFreeKick: takerLabels(matchday.squad?.takers?.directFreeKick),
        },
        generatedLabel: `Stand ${new Date().toLocaleDateString('de-CH')}`,
      });
      pdf.save(`${team?.name || 'team'}_${matchday.title}_garderobe_${format.toUpperCase()}.pdf`);
      if (notice) toast(notice);
    } catch (err) {
      console.error('PDF export error:', err);
      toast({ title: localText('PDF konnte nicht erstellt werden', 'Impossible de créer le PDF'), description: localText('Bitte versuche es erneut.', 'Réessaie.'), variant: 'destructive' });
    } finally {
      setExportingPDF(false);
    }
  };

  const handleExportMatchPack = async () => {
    if (!matchday || pdfLocked()) return;
    setExportingPDF(true);
    try {
      const [jsPDFMod, { renderSetPieceSteps }, QRCodeMod, { addPrintPhase }] = await Promise.all([
        import('jspdf'),
        import('@/utils/offscreenPitchRenderer'),
        import('qrcode'),
        import('@/utils/printPhase'),
      ]);
      const jsPDF = jsPDFMod.default;
      const QRCode = QRCodeMod.default ?? QRCodeMod;

      // A4 portrait dimensions (mm).
      const PW_P = 210;
      const PH_P = 297;
      // A4 landscape dimensions (mm).
      const PW_L = 297;
      const PH_L = 210;
      const MARGIN = 14;
      const FOOTER_H = 10;

      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });

      const teamName = team?.name || localText("Team", "Équipe");
      const matchTitle = matchday.title || localText("Match Pack", "Dossier de match");
      const matchDate = matchday.date
        ? new Date(matchday.date).toLocaleDateString(DATE_LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        : '';
      const generatedStamp = new Date().toLocaleString(DATE_LOCALE);
      const brandGreen: [number, number, number] = [16, 185, 129];
      const inkDark: [number, number, number] = [20, 28, 22];

      // Generated metadata for the footer/header that we add at the end of the
      // build once the total page count is known.
      type PageMeta = { orientation: 'p' | 'l' };
      const pageMeta: PageMeta[] = [{ orientation: 'p' }];

      const currentPage = () => pdf.getNumberOfPages();
      const pageDims = (orientation: 'p' | 'l') =>
        orientation === 'l' ? { w: PW_L, h: PH_L } : { w: PW_P, h: PH_P };

      const fillPageBackground = (orientation: 'p' | 'l') => {
        const { w, h } = pageDims(orientation);
        pdf.setFillColor(255, 255, 255);
        pdf.rect(0, 0, w, h, 'F');
        // Brand stripe at top.
        pdf.setFillColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.rect(0, 0, w, 3, 'F');
      };

      const addPage = (orientation: 'p' | 'l') => {
        pdf.addPage('a4', orientation);
        pageMeta.push({ orientation });
        fillPageBackground(orientation);
      };

      fillPageBackground('p');

      const { shareUrl, qrDataUrl, notice } = await makeMatchdayQr(QRCode);

      // ─── COVER PAGE ────────────────────────────────────────────────────
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
      pdf.setFontSize(11);
      pdf.text('SETPIECE  ·  by PerformIQ', MARGIN, 18);

      pdf.setTextColor(inkDark[0], inkDark[1], inkDark[2]);
      pdf.setFontSize(40);
      const teamLines = pdf.splitTextToSize(teamName, PW_P - MARGIN * 2);
      pdf.text(teamLines, MARGIN, 50);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(13);
      pdf.setTextColor(110, 110, 110);
      pdf.text(localText("MATCH PACK", "DOSSIER DE MATCH"), MARGIN, 60);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(26);
      pdf.setTextColor(inkDark[0], inkDark[1], inkDark[2]);
      const titleLines = pdf.splitTextToSize(matchTitle, PW_P - MARGIN * 2);
      pdf.text(titleLines, MARGIN, 76);
      let coverY = 76 + titleLines.length * 10;

      if (matchday.opponent) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(16);
        pdf.setTextColor(80, 80, 80);
        pdf.text(`${localText('vs', 'contre')} ${matchday.opponent}`, MARGIN, coverY);
        coverY += 8;
      }
      if (matchDate) {
        pdf.setFontSize(12);
        pdf.setTextColor(120, 120, 120);
        pdf.text(matchDate, MARGIN, coverY);
        coverY += 8;
      }

      // QR card on the right side of the cover page.
      const qrSize = 70;
      const qrX = PW_P - MARGIN - qrSize;
      const qrY = 120;
      if (qrDataUrl) {
        pdf.setDrawColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.setLineWidth(0.6);
        pdf.setFillColor(247, 250, 247);
        pdf.roundedRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 26, 3, 3, 'FD');
        pdf.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(inkDark[0], inkDark[1], inkDark[2]);
        pdf.text(localText("Scan for player view", "Scanner pour ouvrir la vue joueur"), qrX + qrSize / 2, qrY + qrSize + 8, { align: 'center' });
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.setTextColor(120, 120, 120);
        const urlLine = shareUrl.length > 36 ? shareUrl.slice(0, 36) + '…' : shareUrl;
        pdf.text(urlLine, qrX + qrSize / 2, qrY + qrSize + 13, { align: 'center' });
      }

      // Cover-page coaching notes block.
      let coverNotesY = 140;
      if (matchday.notes) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.text(localText("COACHING NOTES", "CONSIGNES DU COACH"), MARGIN, coverNotesY);
        coverNotesY += 6;
        pdf.setDrawColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.setLineWidth(0.4);
        pdf.line(MARGIN, coverNotesY, MARGIN + 80, coverNotesY);
        coverNotesY += 5;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(11);
        pdf.setTextColor(50, 50, 50);
        const wrapWidth = qrX - MARGIN - 8;
        const noteLines = pdf.splitTextToSize(matchday.notes, wrapWidth);
        const maxLines = Math.floor((PH_P - coverNotesY - 30) / 5.5);
        const shown = noteLines.slice(0, maxLines);
        pdf.text(shown, MARGIN, coverNotesY);
      }

      const pieces = matchday.setPieces || [];
      const detailResults = await Promise.allSettled(
        pieces.map(sp => getSetPiece(teamId, sp.id))
      );
      const detailMap = new Map<string, Awaited<ReturnType<typeof getSetPiece>>>();
      detailResults.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
          detailMap.set(pieces[idx].id, result.value);
        }
      });
      const contents = pieces.map(sp => {
        const detail = detailMap.get(sp.id);
        return releasedContent(detail ?? sp, detail?.roles ?? []);
      });

      const playerList = (players || []).map((p: Player) => ({
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        shirtNumber: p.shirtNumber,
      }));

      // Table of contents on the cover (bottom).
      if (pieces.length > 0) {
        let tocY = PH_P - 30 - Math.min(pieces.length, 6) * 5;
        if (tocY < coverNotesY + 30) tocY = PH_P - 50;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.text(localText("IN THIS PACK", "DANS CE DOSSIER"), MARGIN, tocY);
        tocY += 5;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(60, 60, 60);
        pieces.slice(0, 8).forEach((sp, i) => {
          pdf.text(`${i + 1}.  ${contents[i]?.title ?? sp.title}  ·  ${categoryLabel(sp.category)}`, MARGIN, tocY);
          tocY += 5;
        });
      }

      // ─── PER-SET-PIECE SECTIONS ────────────────────────────────────────
      for (let pi = 0; pi < pieces.length; pi++) {
        const sp = pieces[pi];
        const spDetail = detailMap.get(sp.id) || null;
        const content = contents[pi];
        const title = content?.title ?? sp.title;
        const description = content ? content.description : NOT_RELEASED;
        const roles = content?.roles ?? [];

        // Section starts on a new portrait page.
        addPage('p');

        // Section header.
        const category = categoryLabel(sp.category).toUpperCase();
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setFillColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.roundedRect(MARGIN, 18, pdf.getTextWidth(category) + 6, 7, 1.5, 1.5, 'F');
        pdf.setTextColor(255, 255, 255);
        pdf.text(category, MARGIN + 3, 23);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(150, 150, 150);
        pdf.text(`${localText('SET PIECE', 'COMBINAISON')} ${pi + 1} ${localText('OF', 'SUR')} ${pieces.length}`, PW_P - MARGIN, 23, { align: 'right' });

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(26);
        pdf.setTextColor(inkDark[0], inkDark[1], inkDark[2]);
        const titleW = PW_P - MARGIN * 2;
        const spTitleLines = pdf.splitTextToSize(title, titleW);
        pdf.text(spTitleLines, MARGIN, 38);
        let yOff = 38 + spTitleLines.length * 9;

        pdf.setDrawColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.setLineWidth(0.6);
        pdf.line(MARGIN, yOff, MARGIN + 30, yOff);
        yOff += 8;

        if (description) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(12);
          pdf.setTextColor(45, 45, 45);
          const descLines = pdf.splitTextToSize(description, titleW);
          pdf.text(descLines, MARGIN, yOff);
          yOff += descLines.length * 5.5 + 3;
        }

        if (content?.coachingNotes) {
          pdf.setFillColor(245, 250, 245);
          const noteLines = pdf.splitTextToSize(content.coachingNotes, titleW - 10);
          const noteBlockH = noteLines.length * 5 + 12;
          pdf.roundedRect(MARGIN, yOff, titleW, noteBlockH, 2, 2, 'F');
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(9);
          pdf.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
          pdf.text(localText("COACHING NOTES", "CONSIGNES DU COACH"), MARGIN + 5, yOff + 6);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(11);
          pdf.setTextColor(60, 60, 60);
          pdf.text(noteLines, MARGIN + 5, yOff + 11);
          yOff += noteBlockH + 6;
        }

        // Roles & assignments table.
        const assignments = (spDetail?.assignments || []).map((a: RoleAssignment) => ({
          roleId: a.roleId,
          playerId: a.playerId,
        }));

        if (roles.length > 0) {
          // Make sure the table fits on the section page; otherwise let it
          // start at the top of a fresh portrait page so it never breaks.
          const tableRowH = 8;
          const tableHeaderH = 10;
          const tableTotalH = tableHeaderH + roles.length * tableRowH + 10;
          if (yOff + tableTotalH > PH_P - 25) {
            addPage('p');
            yOff = 22;
          }

          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(13);
          pdf.setTextColor(inkDark[0], inkDark[1], inkDark[2]);
          pdf.text(localText("Roles & Assignments", "Rôles et attributions"), MARGIN, yOff);
          yOff += 4;

          // Header row.
          pdf.setFillColor(brandGreen[0], brandGreen[1], brandGreen[2]);
          pdf.rect(MARGIN, yOff, titleW, tableHeaderH, 'F');
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(10);
          pdf.setTextColor(255, 255, 255);
          pdf.text(localText("ROLE", "RÔLE"), MARGIN + 4, yOff + 6.5);
          pdf.text(localText("PLAYER", "JOUEUR"), MARGIN + 70, yOff + 6.5);
          pdf.text('#', MARGIN + titleW - 12, yOff + 6.5);
          yOff += tableHeaderH;

          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(11);
          for (let ri = 0; ri < roles.length; ri++) {
            const role = roles[ri];
            const assignment = spDetail?.assignments?.find((a: RoleAssignment) => a.roleId === role.id);
            const player = assignment ? players?.find((p: Player) => p.id === assignment.playerId) : null;
            const playerName = player ? `${player.firstName} ${player.lastName}` : localText("Unassigned", "Non attribué");
            const shirt = player?.shirtNumber != null ? `#${player.shirtNumber}` : '—';

            if (ri % 2 === 0) {
              pdf.setFillColor(248, 250, 248);
              pdf.rect(MARGIN, yOff, titleW, tableRowH, 'F');
            }
            pdf.setTextColor(inkDark[0], inkDark[1], inkDark[2]);
            pdf.text(role.name, MARGIN + 4, yOff + 5.5);
            pdf.setTextColor(player ? 40 : 150, player ? 40 : 150, player ? 40 : 150);
            pdf.text(playerName, MARGIN + 70, yOff + 5.5);
            pdf.setFont('helvetica', 'bold');
            pdf.setTextColor(player ? brandGreen[0] : 150, player ? brandGreen[1] : 150, player ? brandGreen[2] : 150);
            pdf.text(shirt, MARGIN + titleW - 12, yOff + 5.5);
            pdf.setFont('helvetica', 'normal');
            yOff += tableRowH;
          }
          // Table border.
          pdf.setDrawColor(220, 230, 220);
          pdf.setLineWidth(0.3);
          pdf.rect(MARGIN, yOff - roles.length * tableRowH - tableHeaderH, titleW, roles.length * tableRowH + tableHeaderH);
        }

        // ─── DIAGRAM PAGES (landscape) ─────────────────────────────────
        const boardData = content?.boardData ?? {};
        const hasBoard = Object.keys(boardData).length > 0;

        if (hasBoard) {
          const stepImages = renderSetPieceSteps({
            boardData,
            roles,
            assignments,
            players: playerList,
            category: sp.category,
          });

          for (const stepImage of stepImages) {
            addPage('l');

            // Diagram-page header.
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(10);
            pdf.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
            pdf.text(title.toUpperCase(), MARGIN, 14);
            pdf.setFont('helvetica', 'normal');
            pdf.setTextColor(120, 120, 120);
            pdf.text(categoryLabel(sp.category).toUpperCase(), PW_L - MARGIN, 14, { align: 'right' });

            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(18);
            pdf.setTextColor(inkDark[0], inkDark[1], inkDark[2]);
            pdf.text(stepImage.stepLabel, MARGIN, 23);

            // Diagram fills the rest of the page above the legend/footer.
            const legendH = 14;
            const topPad = 26;
            const availW = PW_L - MARGIN * 2;
            const availH = PH_L - topPad - FOOTER_H - legendH - 4;
            const aspect = stepImage.aspect || (1400 / 990);
            let imgW = availW;
            let imgH = imgW / aspect;
            if (imgH > availH) {
              imgH = availH;
              imgW = imgH * aspect;
            }
            const imgX = (PW_L - imgW) / 2;
            const imgY = topPad;
            addPrintPhase(pdf, stepImage, imgX, imgY, imgW, imgH);

            // Legend strip beneath the diagram.
            const legendY = imgY + imgH + 3;
            drawLegend(pdf, MARGIN, legendY, availW);
          }
        }
      }

      // ─── FOOTERS (added after total page count is known) ───────────────
      const total = currentPage();
      for (let p = 1; p <= total; p++) {
        pdf.setPage(p);
        const meta = pageMeta[p - 1] || { orientation: 'p' };
        const { w, h } = pageDims(meta.orientation);
        pdf.setDrawColor(220, 230, 220);
        pdf.setLineWidth(0.3);
        pdf.line(MARGIN, h - FOOTER_H, w - MARGIN, h - FOOTER_H);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(140, 140, 140);
        pdf.text(`${teamName}  ·  ${matchTitle}`, MARGIN, h - 5);
        pdf.text(`${localText('Page', 'Page')} ${p} / ${total}`, w / 2, h - 5, { align: 'center' });
        pdf.text(`${localText('Generated', 'Créé le')} ${generatedStamp}`, w - MARGIN, h - 5, { align: 'right' });
      }

      pdf.save(`${team?.name || 'team'}_${matchday.title}_matchpack.pdf`);
      if (notice) toast(notice);
    } catch (err) {
      console.error('PDF export error:', err);
      toast({ title: localText('PDF konnte nicht erstellt werden', 'Impossible de créer le PDF'), description: localText('Bitte versuche es erneut.', 'Réessaie.'), variant: 'destructive' });
    } finally {
      setExportingPDF(false);
    }
  };

  // Compact legend for diagram pages: arrow styles + marker styles.
  const drawLegend = (pdf: JsPDFType, x: number, y: number, w: number) => {
    const h = 12;
    pdf.setFillColor(247, 250, 247);
    pdf.setDrawColor(200, 215, 200);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(80, 80, 80);
    pdf.text(localText("LEGEND", "LÉGENDE"), x + 3, y + 4.5);

    let cx = x + 22;
    const drawArrow = (sx: number, sy: number, ex: number, ey: number, dashed: boolean) => {
      pdf.setLineWidth(0.45);
      pdf.setDrawColor(11, 31, 18);
      if (dashed) pdf.setLineDashPattern([1.8, 1.25], 0);
      else pdf.setLineDashPattern([], 0);
      pdf.line(sx, sy, ex - 1.35, ey);
      pdf.setLineDashPattern([], 0);
      pdf.setFillColor(11, 31, 18);
      pdf.triangle(ex, ey, ex - 1.8, ey - 0.76, ex - 1.8, ey + 0.76, 'F');
    };
    const drawCircle = (px: number, py: number, fill: [number, number, number], label: string) => {
      pdf.setFillColor(fill[0], fill[1], fill[2]);
      pdf.setDrawColor(11, 31, 18);
      pdf.setLineWidth(0.4);
      pdf.circle(px, py, 1.8, 'FD');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(60, 60, 60);
      pdf.text(label, px + 3, py + 1);
    };

    const midY = y + h / 2;

    // Pass (solid)
    drawArrow(cx, midY, cx + 10, midY, false);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(60, 60, 60);
    pdf.text(localText("Pass", "Passe"), cx + 12, midY + 1);
    cx += 28;

    // Run (dashed)
    drawArrow(cx, midY, cx + 10, midY, true);
    pdf.text(localText("Run", "Course"), cx + 12, midY + 1);
    cx += 28;

    // Player
    drawCircle(cx, midY, [6, 95, 70], localText("Player", "Joueur"));
    cx += 22;

    // Opponent
    drawCircle(cx, midY, [127, 29, 29], localText("Opponent", "Adversaire"));
    cx += 28;

    // Goalkeeper
    drawCircle(cx, midY, [180, 83, 9], localText("Goalkeeper", "Gardien"));
    cx += 30;

    // Ball
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(11, 31, 18);
    pdf.setLineWidth(0.5);
    pdf.circle(cx, midY, 1.6, 'FD');
    pdf.setFillColor(11, 31, 18);
    pdf.circle(cx, midY, 0.5, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(60, 60, 60);
    pdf.text(localText("Ball", "Ballon"), cx + 3, midY + 1);
  };
  const [shareLink, setShareLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareScope, setShareScope] = useState<'all' | 'selected'>('all');
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
  const [expiryHours, setExpiryHours] = useState<string>('');

  const matchdayPieceIds = matchday?.setPieces?.map(sp => sp.id) || [];
  const availablePieces = allSetPieces?.filter(sp => !matchdayPieceIds.includes(sp.id) && sp.status !== 'archived') || [];
  const selectedCollection = collections?.find(item => item.id === collectionId);
  const pickerPieces = selectedCollection ? availablePieces.filter(piece => selectedCollection.setPieceIds.includes(piece.id)) : availablePieces;

  const reportFailure = (title: string, err: unknown) => toast({ title, description: describeError(err, localText('Prüfe die Verbindung und versuche es nochmals.', 'Vérifie ta connexion et réessaie.')), variant: 'destructive' });

  const handleAdd = async (spId: string) => {
    // The button locks with the next render, which can be too late for a double tap.
    if (queryClient.isMutating({ mutationKey: ['addSetPieceToMatchday'] })) return;
    try {
      await addToMatchday.mutateAsync({ teamId, matchdayId, data: { setPieceId: spId } });
    } catch (err) {
      reportFailure(localText('Standard nicht hinzugefügt', 'Combinaison non ajoutée'), err);
      return;
    }
    setAddOpen(false);
    refetch();
  };

  const handleRemove = async (spId: string) => {
    try {
      await removeFromMatchday.mutateAsync({ teamId, matchdayId, data: { setPieceId: spId } });
    } catch (err) {
      reportFailure(localText('Standard nicht entfernt', 'Combinaison non retirée'), err);
      return;
    }
    refetch();
  };

  const [shareError, setShareError] = useState('');
  const [sharing, setSharing] = useState(false);

  const showShareLink = (link: ShareLink) => {
    setShareScope(link.playerScope?.length ? 'selected' : 'all');
    setShareLink(`${window.location.origin}${import.meta.env.BASE_URL}p/${link.token}`);
  };

  const handleShare = async () => {
    setShareError('');
    if (shareScope === 'selected' && selectedPlayers.length === 0) {
      setShareError(localText("Please select at least one player, or choose \"All Players\".", "Sélectionne au moins un joueur ou choisis tous les joueurs."));
      return;
    }
    const body: CreateShareLinkBody = {
      matchdayScope: matchdayId,
    };
    if (shareScope === 'selected') {
      body.playerScope = selectedPlayers;
    }
    if (expiryHours && parseInt(expiryHours) > 0) {
      const expiry = new Date(Date.now() + parseInt(expiryHours) * 60 * 60 * 1000);
      body.expiresAt = expiry.toISOString();
    }
    setSharing(true);
    try {
      const { data: links } = await refetchShareLinks({ throwOnError: true });
      const same = expiryHours ? undefined : findSameLink(links ?? [], matchdayId, body.playerScope);
      showShareLink(same ?? await createShareLink.mutateAsync({ teamId, data: body }));
      if (!same) void refetchShareLinks();
    } catch (err) {
      setShareError(describeShareError(err));
    } finally {
      setSharing(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
    } catch {
      toast({ title: localText('Kopieren nicht möglich', 'Copie impossible'), description: shareLink, variant: 'destructive' });
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const togglePlayer = (playerId: string) => {
    setSelectedPlayers(prev =>
      prev.includes(playerId) ? prev.filter(id => id !== playerId) : [...prev, playerId]
    );
  };

  // ─── Pack completeness (derived from existing data only) ──────────────────
  const packPieces = matchday?.setPieces ?? [];
  const isAbsent = (playerId: string) => {
    const player = players?.find(p => p.id === playerId);
    return !!player && !!absenceReason(player, matchday?.squad);
  };
  const pieceStats = packPieces.map(sp => {
    const detail = detailMap.get(sp.id);
    const roles = detail?.roles ?? [];
    const assignments = detail?.assignments ?? [];
    const totalRoles = roles.length;
    const assignedRoles = roles.filter(r => assignments.some(a => a.roleId === r.id && a.playerId && !isAbsent(a.playerId))).length;
    const missing = totalRoles - assignedRoles;
    const isOffensive = sideOf(sp.category) === 'attack';
    return { sp, detail, roles, totalRoles, assignedRoles, missing, isOffensive, loaded: !!detail };
  });

  const opponent = matchday?.opponent?.trim();
  const earlier = opponent ? matchRecord(allSetPieces ?? [], matchdays ?? [], { opponent: opponentKey(opponent), exceptMatch: matchdayId }) : [];

  const totalRolesAll = pieceStats.reduce((sum, p) => sum + p.totalRoles, 0);
  const assignedRolesAll = pieceStats.reduce((sum, p) => sum + p.assignedRoles, 0);
  const openRoles = totalRolesAll - assignedRolesAll;
  const notReadyCount = packPieces.filter(sp => !isReleased(sp.status)).length;

  const hasSquad = (matchday?.squad?.starters?.length ?? 0) > 0;
  const hasPieces = packPieces.length > 0;
  const rolesComplete = totalRolesAll > 0 && openRoles === 0;
  const isShared = (shareLinks ?? []).some(l => l.matchdayScope === matchdayId && isLinkValid(l));
  const readinessComplete = hasPieces && notReadyCount === 0;

  const squadIsDirty = (() => {
    const persisted = matchday?.squad;
    const persistedStarters = new Set(persisted?.starters ?? []);
    const persistedBench = new Set(persisted?.bench ?? []);
    if (persistedStarters.size !== starterIds.size || persistedBench.size !== benchIds.size) return true;
    for (const id of starterIds) if (!persistedStarters.has(id)) return true;
    for (const id of benchIds) if (!persistedBench.has(id)) return true;
    return false;
  })();

  const packSteps = [
    { key: 'squad', label: localText("Squad selected", "Effectif sélectionné"), done: hasSquad, open: hasSquad ? null : localText("Squad not set", "Effectif à définir") },
    { key: 'pieces', label: localText("Set pieces added", "Combinaisons ajoutées"), done: hasPieces, open: hasPieces ? null : localText("No set pieces", "Aucune combinaison") },
    { key: 'roles', label: localText("Roles assigned", "Rôles attribués"), done: rolesComplete, open: rolesComplete ? null : (totalRolesAll === 0 ? localText("No roles yet", "Aucun rôle") : `${openRoles} ${openRoles === 1 ? localText('open role', 'rôle à attribuer') : localText('open roles', 'rôles à attribuer')}`) },
    { key: 'shared', label: localText("Player pack shared", "Dossier partagé"), done: isShared, open: isShared ? null : localText("Not shared", "Non partagé") },
    { key: 'readiness', label: localText("Standards freigegeben", "Combinaisons publiées"), done: readinessComplete, open: readinessComplete ? null : (!hasPieces ? localText("No set pieces", "Aucune combinaison") : `${notReadyCount} ${localText('nicht freigegeben', 'non publiées')}`) },
  ];
  const completedSteps = packSteps.filter(s => s.done).length;
  const packPercent = Math.round((completedSteps / packSteps.length) * 100);
  const openItems = packSteps.filter(s => !s.done).map(s => s.open as string);

  return (
    <CoachLayout teamId={teamId} teamName={team?.name}>
      <div className="flex flex-wrap md:flex-nowrap items-center gap-4 mb-8">
        <Link href={`/teams/${teamId}/matchdays`}>
          <Button variant="ghost" size="icon" aria-label={localText("Zurück zu den Spieltagen", "Retour aux matchs")} className="rounded-xl w-10 h-10 bg-white/[0.04] hover:bg-white/[0.08]"><ArrowLeft className="h-5 w-5" /></Button>
        </Link>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1">
            <h1 className="text-2xl font-display font-bold text-white truncate">{matchday?.title}</h1>
            {matchday && <MatchdayEditDialog teamId={teamId} matchday={matchday} onSaved={() => { void refetch(); }} />}
          </div>
          <p className="text-muted-foreground text-sm">
            {matchday?.opponent ? `${localText('vs', 'contre')} ${matchday.opponent}` : ''}
            {matchday?.date && ` · ${new Date(matchday.date).toLocaleDateString(DATE_LOCALE)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" disabled={exportingPDF} data-tutorial="print" className="rounded-xl">
                {exportingPDF ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileDown className="h-4 w-4 mr-2" />}
                {exportingPDF ? localText("Wird erstellt…", "Création…") : localText("Drucken", "Imprimer")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => handleExportLockerSheet('a4')}>{localText("Garderobe · A4 (bis 6 Varianten)", "Vestiaire · A4 (6 variantes max.)")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => handleExportLockerSheet('a3')}>{localText("Garderobe · A3 (bis 12 Varianten)", "Vestiaire · A3 (12 variantes max.)")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={handleExportMatchPack}>{localText("Detailmappe (mehrseitig)", "Dossier détaillé (plusieurs pages)")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="sm" variant="outline" data-tutorial="share" onClick={() => { setShareLink(''); setShareScope('all'); setSelectedPlayers([]); setExpiryHours(''); setShareError(''); void refetchShareLinks(); setShareOpen(true); }} className="border-primary/30 text-primary rounded-xl">
            <QrCode className="h-4 w-4 mr-2" /> {localText("Share", "Partager")}
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)} className="rounded-xl">
            <Plus className="h-4 w-4 mr-2" /> {localText("Add Set Piece", "Ajouter une combinaison")}
          </Button>
          <Button size="sm" variant="ghost" onClick={tour.start} aria-label={localText("Tour starten", "Lancer la visite")} className="rounded-xl text-muted-foreground hover:text-white">
            <HelpCircle className="h-4 w-4 mr-1.5" /> {localText("Tour", "Visite")}
          </Button>
        </div>
      </div>
      <TutorialOverlay open={tour.open} onClose={tour.close} tour={MATCHDAY_TOUR} />

      {matchday && (
        <Card className="mb-6 border-white/[0.08]">
          <CardContent className="p-5">
            <div className="flex items-end justify-between gap-4 mb-3">
              <div className="min-w-0">
                <p className="section-label">{localText("Matchday Pack Readiness", "Préparation du dossier de match")}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {completedSteps} {localText('of', 'sur')} {packSteps.length} {localText('steps complete', 'étapes terminées')}
                  {openItems.length > 0 && (
                    <> · <span className="text-amber-400">{openItems.join(' · ')}</span></>
                  )}
                </p>
              </div>
              <span className="text-2xl font-display font-bold text-white tabular-nums shrink-0">{packPercent}%</span>
            </div>
            <Progress aria-label={localText("Vorbereitung", "Préparation")} value={packPercent} className="mb-4" />
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {packSteps.map(step => (
                <div
                  key={step.key}
                  className={cn(
                    'flex items-center gap-2 rounded-xl px-3 py-2 border',
                    step.done ? 'bg-emerald-500/[0.08] border-emerald-500/20' : 'bg-white/[0.02] border-white/[0.06]'
                  )}
                >
                  {step.done
                    ? <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    : <CircleDashed className="h-4 w-4 text-muted-foreground/50 shrink-0" />}
                  <div className="min-w-0">
                    <p className={cn('text-xs font-medium truncate', step.done ? 'text-white' : 'text-muted-foreground')}>{step.label}</p>
                    {step.open && <p className="text-[10px] text-amber-400/80 truncate">{step.open}</p>}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {matchday && players && (
        <>
          <MatchdayAbsences
            key={matchdayId}
            teamId={teamId}
            matchdayId={matchdayId}
            pieces={packPieces.flatMap(sp => detailMap.get(sp.id) ?? [])}
            players={players}
            squad={matchday.squad ?? null}
            squadIsDirty={squadIsDirty}
            onChanged={() => setAppliedCount(count => count + 1)}
            onSquadSaved={() => refetch()}
          />
          <MatchdaySquadSection
            teamId={teamId}
            matchdayId={matchdayId}
            players={players}
            starterIds={starterIds}
            benchIds={benchIds}
            onChange={({ starters, bench }) => {
              setStarterIds(starters);
              setBenchIds(bench);
            }}
            persistedSquad={matchday.squad ?? null}
            onSaved={() => refetch()}
          />
          <MatchdayMarking
            key={`marking-${matchdayId}`}
            teamId={teamId}
            matchdayId={matchdayId}
            pieces={packPieces.flatMap(sp => detailMap.get(sp.id) ?? [])}
            players={players}
            squad={matchday.squad ?? null}
            onSaved={() => refetch()}
          />
          <MatchdayAssistant
            teamId={teamId}
            matchdayId={matchdayId}
            players={players}
            setPieces={(matchday.setPieces ?? []).map(sp => ({ id: sp.id, title: sp.title }))}
            starterIds={starterIds}
            benchIds={benchIds}
            squadIsDirty={squadIsDirty}
            onApplied={() => setAppliedCount(count => count + 1)}
          />
        </>
      )}

      {earlier.length > 0 && (
        <Card className="mb-6 border-white/[0.08]">
          <CardContent className="p-5">
            <h2 className="mb-3 break-words font-display text-lg font-bold text-white">{localText('Bisher gegen', 'Jusqu’ici contre')} {opponent}</h2>
            <RecordTable groups={earlier} />
          </CardContent>
        </Card>
      )}

      <div className="mb-5">
        <p className="section-label mb-3">{localText("Match Pack (", "Dossier de match (")}{matchday?.setPieces?.length || 0} {localText('set pieces', 'combinaisons')})</p>
      </div>

      {matchday?.setPieces?.length === 0 ? (
        <Card className="border-dashed border-white/10">
          <CardContent className="p-10 text-center">
            <div className="w-16 h-16 rounded-2xl bg-white/[0.04] flex items-center justify-center mx-auto mb-4">
              <LayoutDashboard className="h-8 w-8 text-muted-foreground/40" />
            </div>
            <p className="text-muted-foreground text-sm mb-1">{localText("No set pieces in this match pack yet.", "Ce dossier ne contient encore aucune combinaison.")}</p>
            <p className="text-muted-foreground/60 text-xs mb-5">{localText("Add set pieces to build your matchday preparation pack.", "Ajoute des combinaisons pour préparer le match.")}</p>
            <Button size="sm" onClick={() => setAddOpen(true)} className="rounded-xl"><Plus className="h-4 w-4 mr-2" /> {localText("Add Set Piece", "Ajouter une combinaison")}</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {pieceStats.map(({ sp, detail, totalRoles, assignedRoles, missing, isOffensive, loaded }, idx) => {
            const ready = loaded && totalRoles > 0 && missing === 0 && isReleased(sp.status);
            return (
              <motion.div key={sp.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.04 }}>
                <Card className="overflow-hidden group hover:border-white/[0.12] transition-all">
                  <div className="flex items-center gap-3 p-3 pr-3 sm:pr-4">
                    {/* Pitch thumbnail (shared geometry renderer) */}
                    <div className="w-12 shrink-0">
                      <Pitch
                        roles={(detail?.roles ?? []).map(r => ({ id: r.id, name: r.name, startPosition: r.startPosition }))}
                        halfPitch={pitchOrientationForCategory(sp.category) === 'half'}
                        className="aspect-[3/4] rounded-lg shadow-none border-white/[0.08]"
                      />
                    </div>

                    {/* Name + category + type badge */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-sm text-white truncate group-hover:text-primary/90 transition-colors">{sp.title}</h3>
                        <span className={cn(
                          'px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider shrink-0 border',
                          isOffensive ? 'bg-primary/10 text-primary border-primary/25' : 'bg-sky-500/10 text-sky-400 border-sky-500/25'
                        )}>{isOffensive ? localText("Off", "Att.") : localText("Def", "Déf.")}</span>
                      </div>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">{categoryLabel(sp.category)}</p>
                    </div>

                    {/* Assigned roles fraction */}
                    <div className="hidden sm:flex flex-col items-end shrink-0 w-14">
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground/60">{localText("Roles", "Rôles")}</span>
                      <span className="text-sm font-bold text-white tabular-nums">{loaded ? `${assignedRoles}/${totalRoles}` : '—'}</span>
                    </div>

                    {/* Readiness indicator + problem hint */}
                    <div className="flex flex-col items-end shrink-0 w-20 sm:w-24">
                      {!loaded ? (
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground/40" />
                      ) : ready ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" /> {localText("Ready", "Prêt")}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 text-right">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {missing > 0 ? `${missing} ${localText('missing', 'à attribuer')}` : (totalRoles === 0 ? localText("No roles", "Aucun rôle") : localText("In progress", "En cours"))}
                        </span>
                      )}
                    </div>

                    {/* Compact edit / delete actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      <Link href={`/teams/${teamId}/set-pieces/${sp.id}/editor`}>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10" title={localText("Edit set piece", "Modifier la combinaison")}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={() => handleRemove(sp.id)} title={localText("Remove from pack", "Retirer du dossier")}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {matchday && (
                    <div className="border-t border-white/[0.06] px-3 pt-3 pb-1">
                      {/* The listed set piece is refreshed after each entry, the matchday itself is not. */}
                      <OutcomeButtons piece={allSetPieces?.find(item => item.id === sp.id) ?? sp} match={matchday} log={outcomeLog} />
                    </div>
                  )}
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="bg-card border-white/[0.08] sm:max-w-md max-h-[70vh] overflow-y-auto rounded-2xl">
          <DialogHeader><DialogTitle>{localText("Add Set Piece to Match Pack", "Ajouter au dossier de match")}</DialogTitle></DialogHeader>
          {!!collections?.length && (
            <PlaybookSelect label={localText("Collection", "Collection")} value={selectedCollection?.id ?? 'all'} onChange={setCollectionId} options={[
              { value: 'all', label: localText("All set pieces", "Toutes les combinaisons") },
              ...[...collections].sort((a, b) => a.name.localeCompare(b.name)).map(item => ({ value: item.id, label: item.name })),
            ]} />
          )}
          {pickerPieces.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">{selectedCollection ? localText("No available set pieces in this collection.", "Aucune combinaison disponible dans cette collection.") : localText("No set pieces available to add.", "Aucune combinaison à ajouter.")}</p>
          ) : (
            <div className="space-y-2 pt-2">
              {pickerPieces.map(sp => (
                <button key={sp.id} onClick={() => handleAdd(sp.id)} disabled={addToMatchday.isPending} className="w-full flex items-center justify-between p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:border-primary/30 hover:bg-white/[0.05] transition-all text-left active:scale-[0.99]">
                  <div>
                    <p className="font-semibold text-sm text-white">{sp.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{categoryLabel(sp.category)}</p>
                  </div>
                  <StatusBadge status={sp.status} />
                </button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="bg-card border-white/[0.08] sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Share2 className="h-5 w-5 text-primary" /> {localText("Share Match Pack", "Partager le dossier de match")}</DialogTitle></DialogHeader>

          {!shareLink ? (
            <div className="space-y-5 pt-2">
              <div className="space-y-2.5">
                <label className="section-label flex items-center gap-2">
                  <Users className="h-3.5 w-3.5" /> {localText("Player Scope", "Destinataires")}
                </label>
                <div className="flex gap-3">
                  <button
                    onClick={() => setShareScope('all')}
                    className={`flex-1 p-4 rounded-2xl border-2 text-sm text-left transition-all ${shareScope === 'all' ? 'bg-primary/[0.08] border-primary/40 text-white' : 'bg-white/[0.02] border-white/[0.06] text-muted-foreground hover:border-white/[0.15]'}`}
                  >
                    <p className="font-semibold">{localText("Team Link", "Lien de l’équipe")}</p>
                    <p className="text-xs opacity-70 mt-1">{localText("Players identify themselves when they open", "Les joueurs s’identifient à l’ouverture")}</p>
                  </button>
                  <button
                    onClick={() => setShareScope('selected')}
                    className={`flex-1 p-4 rounded-2xl border-2 text-sm text-left transition-all ${shareScope === 'selected' ? 'bg-primary/[0.08] border-primary/40 text-white' : 'bg-white/[0.02] border-white/[0.06] text-muted-foreground hover:border-white/[0.15]'}`}
                  >
                    <p className="font-semibold">{localText("Selected Players", "Joueurs sélectionnés")}</p>
                    <p className="text-xs opacity-70 mt-1">{localText("Restrict to specific players only", "Limiter l’accès aux joueurs choisis")}</p>
                  </button>
                </div>
              </div>

              {shareScope === 'selected' && players && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto rounded-xl border border-white/[0.06] p-2">
                  {players.map((p: Player) => (
                    <label key={p.id} className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/[0.04] cursor-pointer transition-colors">
                      <input
                        type="checkbox"
                        checked={selectedPlayers.includes(p.id)}
                        onChange={() => togglePlayer(p.id)}
                        className="rounded border-white/20 accent-primary"
                      />
                      <span className="text-sm text-white">{p.firstName} {p.lastName}</span>
                      {p.shirtNumber && <span className="text-xs text-muted-foreground ml-auto">#{p.shirtNumber}</span>}
                    </label>
                  ))}
                </div>
              )}

              <div className="space-y-2.5">
                <label className="section-label flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5" /> {localText("Expiry (optional)", "Expiration (facultative)")}
                </label>
                <select
                  value={expiryHours}
                  onChange={e => setExpiryHours(e.target.value)}
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm focus:border-primary/40 focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                >
                  <option value="">{localText("No expiry", "Sans expiration")}</option>
                  <option value="1">{localText("1 hour", "1 heure")}</option>
                  <option value="6">{localText("6 hours", "6 heures")}</option>
                  <option value="24">{localText("24 hours", "24 heures")}</option>
                  <option value="48">{localText("48 hours", "48 heures")}</option>
                  <option value="168">{localText("1 week", "1 semaine")}</option>
                </select>
              </div>

              {shareError && (
                <div role="alert" className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-sm">
                  {shareError}
                </div>
              )}
              <Button className="w-full rounded-xl py-3" onClick={handleShare} disabled={sharing}>
                {sharing ? localText("Generating...", "Création…") : localText("Generate Share Link", "Créer le lien de partage")}
              </Button>
              <ShareLinkList teamId={teamId} onShow={showShareLink} />
            </div>
          ) : (
            <div className="flex flex-col items-center py-6">
              <div className="bg-white p-5 rounded-2xl mb-5 shadow-lg">
                <QRCodeSVG value={shareLink} size={180} />
              </div>
              <p className="text-xs text-muted-foreground mb-5 text-center max-w-xs">
                {shareScope === 'all' ? localText("Shared team access link — players will identify themselves when they open it", "Lien d’équipe partagé avec identification à l’ouverture") : localText("Player-specific link — only the selected player can access", "Lien individuel réservé au joueur sélectionné")}
              </p>
              <div className="flex gap-2 w-full">
                <input readOnly value={shareLink} className="flex-1 bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-2.5 text-xs text-foreground" />
                <Button size="sm" variant="outline" onClick={handleCopy} className="min-w-[70px] rounded-xl">
                  {copied ? <><Check className="h-3 w-3 mr-1" /> {localText("Copied", "Copié")}</> : <><Copy className="h-3 w-3 mr-1" /> {localText("Copy", "Copier")}</>}
                </Button>
              </div>
              <Button variant="ghost" size="sm" className="mt-4 text-xs text-muted-foreground" onClick={() => { setShareLink(''); }}>
                {localText("Generate New Link", "Créer un autre lien")}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </CoachLayout>
  );
}
