import { jsPDF } from 'jspdf';
import type { HandoverReport } from './types';

export function downloadHandoverPdf(report: HandoverReport): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  let y = 48;

  // Header band
  doc.setFillColor(11, 15, 20);
  doc.rect(0, 0, 595, 86, 'F');

  doc.setTextColor(245, 158, 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('GoldenHour', margin, 38);

  doc.setTextColor(243, 246, 250);
  doc.setFontSize(11);
  doc.text(`AMBULANCE ER HANDOVER  •  TRIP #${report.tripId}`, margin, 58);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(180, 190, 204);
  doc.text(
    `Unit ${report.ambulanceUnit}  |  Generated ${report.generatedAt}  |  Destination: ${report.destinationHospital} (ETA ${report.etaMinutes} min)`,
    margin,
    74
  );

  // Triage badge top-right
  const badgeColor: [number, number, number] =
    report.severity === 'RED'
      ? [239, 68, 68]
      : report.severity === 'YELLOW'
        ? [245, 158, 11]
        : [34, 197, 94];
  doc.setFillColor(...badgeColor);
  doc.roundedRect(465, 24, 86, 30, 4, 4, 'F');
  doc.setTextColor(11, 15, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(report.severity, 508, 43, { align: 'center' });

  y = 114;

  const sectionHeader = (title: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(title.toUpperCase(), margin, y);
    y += 6;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, 551, y);
    y += 16;
  };

  // Patient & Incident
  sectionHeader('Patient & Incident');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`${report.patientLine}  —  ${report.incident}`, margin, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Consciousness / GCS: ${report.gcs}`, margin, y);
  y += 16;
  doc.text(`Injuries: ${report.injuries.join(', ') || 'None documented'}`, margin, y);
  y += 16;
  doc.text(`Allergies: ${report.allergies.join(', ') || 'None confirmed'}`, margin, y);
  y += 26;

  // Vitals Timeline
  sectionHeader('Vitals Timeline');
  if (report.vitalsTimeline.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.text('No vitals recorded.', margin, y);
    y += 20;
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text('TIME', margin, y);
    doc.text('BP (mmHg)', margin + 85, y);
    doc.text('PULSE (bpm)', margin + 195, y);
    doc.text('SpO2 (%)', margin + 305, y);
    y += 15;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    for (const v of report.vitalsTimeline) {
      doc.text(v.time, margin, y);
      doc.text(
        v.bpSystolic !== undefined && v.bpDiastolic !== undefined
          ? `${v.bpSystolic}/${v.bpDiastolic}`
          : '—',
        margin + 85,
        y
      );
      doc.text(v.pulse !== undefined ? String(v.pulse) : '—', margin + 195, y);
      doc.text(v.spo2 !== undefined ? `${v.spo2}%` : '—', margin + 305, y);
      y += 16;
    }
    y += 10;
  }

  // Treatments Given
  sectionHeader('Treatments & Medications Given');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  if (report.given.length === 0) {
    doc.text('None administered en route.', margin, y);
    y += 20;
  } else {
    for (const g of report.given) {
      doc.text(`•  [${g.time}]  ${g.name}${g.dose ? ` — ${g.dose}` : ''}`, margin, y);
      y += 16;
    }
    y += 10;
  }

  // AI Clinical Flags & ER Preparation
  sectionHeader('AI Flags & Suggested ER Preparation');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(185, 28, 28);
  for (const flag of report.aiFlags) {
    const lines = doc.splitTextToSize(`!  ${flag}`, 500);
    doc.text(lines, margin, y);
    y += lines.length * 14 + 4;
  }
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Prepare: ${report.prepareItems.join(', ') || 'Standard ER bay'}`, margin, y);
  y += 30;

  // Footer advisory disclaimer
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, 760, 551, 760);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  const noteLines = doc.splitTextToSize(report.advisoryNote, 505);
  doc.text(noteLines, margin, 776);

  const fileName = `GoldenHour-Handover-Trip-${report.tripId}.pdf`;
  doc.save(fileName);
  return fileName;
}
