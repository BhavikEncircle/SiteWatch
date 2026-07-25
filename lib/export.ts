import type { ScanReport } from './types';

interface Section {
  heading: string;
  lines: string[];
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString();
}

function categoryLine(label: string, scores: ScanReport['scores']['desktop']): string {
  return `${label} — Performance ${scores.performance ?? 'N/A'}, SEO ${scores.seo ?? 'N/A'}, Accessibility ${scores.accessibility ?? 'N/A'}, Best Practices ${scores.bestPractices ?? 'N/A'}`;
}

function buildReportSections(report: ScanReport, includeAi: boolean): Section[] {
  const sections: Section[] = [
    {
      heading: `${report.domain} — Website Health Report`,
      lines: [
        `URL: ${report.url}`,
        `Scanned: ${formatDate(report.createdAt)}`,
        `Duration: ${Math.round(report.durationMs / 1000)}s`,
        `Overall score: ${report.scores.overall ?? 'N/A'}/100`,
      ],
    },
    {
      heading: 'Category Scores',
      lines: [
        categoryLine('Desktop', report.scores.desktop),
        categoryLine('Mobile', report.scores.mobile),
      ],
    },
  ];

  if (includeAi && report.aiSummary) {
    sections.push({ heading: 'Summary', lines: [report.aiSummary] });
  }

  if (includeAi && report.recommendations.length) {
    sections.push({
      heading: 'Recommendations',
      lines: report.recommendations.map((r, i) =>
        `${i + 1}. ${r.title} — ${r.description}${r.estimatedTime ? ` (Est. ${r.estimatedTime})` : ''}`
      ),
    });
  }

  const severityGroups: Array<{ label: string; severity: ScanReport['issues'][number]['severity'] }> = [
    { label: 'Critical Issues', severity: 'critical' },
    { label: 'Warnings', severity: 'warning' },
    { label: 'Passed Checks', severity: 'passed' },
  ];

  for (const { label, severity } of severityGroups) {
    const issues = report.issues.filter((issue) => issue.severity === severity);
    if (!issues.length) continue;
    sections.push({
      heading: label,
      lines: issues.map((issue) =>
        `[${issue.page}] ${issue.title} — ${issue.description}${issue.howToFix ? ` Fix: ${issue.howToFix}` : ''}`
      ),
    });
  }

  return sections;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportJson(report: ScanReport, domain: string, includeAi: boolean) {
  const data = includeAi ? report : { ...report, aiSummary: '', recommendations: [], issueGroups: [] };
  triggerDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${domain}-sitewatch-report.json`);
}

export async function exportPdf(report: ScanReport, domain: string, includeAi: boolean) {
  const [reactPdf, react, reportDoc] = await Promise.all([
    import('@react-pdf/renderer'),
    import('react'),
    import('./pdf/ReportDocument'),
  ]);
  const element = react.createElement(reportDoc.default, { report, includeAi }) as Parameters<typeof reactPdf.pdf>[0];
  const blob = await reactPdf.pdf(element).toBlob();
  triggerDownload(blob, `${domain}-sitewatch-report.pdf`);
}

function escapeRtf(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}');
}

export function exportRtf(report: ScanReport, domain: string, includeAi: boolean) {
  const parts = ['{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Helvetica;}}\\f0\\fs22'];
  for (const section of buildReportSections(report, includeAi)) {
    parts.push(`\\par\\b ${escapeRtf(section.heading)}\\b0\\par`);
    for (const line of section.lines) {
      parts.push(`${escapeRtf(line)}\\par`);
    }
  }
  parts.push('}');
  triggerDownload(new Blob([parts.join('\n')], { type: 'application/rtf' }), `${domain}-sitewatch-report.rtf`);
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function exportWord(report: ScanReport, domain: string, includeAi: boolean) {
  const body = buildReportSections(report, includeAi)
    .map((section) => `<h2>${escapeHtml(section.heading)}</h2>\n${section.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('\n')}`)
    .join('\n');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapeHtml(domain)} report</title></head>
<body>${body}</body>
</html>`;

  triggerDownload(new Blob([html], { type: 'application/msword' }), `${domain}-sitewatch-report.doc`);
}
