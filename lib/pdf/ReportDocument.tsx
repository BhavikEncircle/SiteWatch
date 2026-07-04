import { Document, Page, View, Text, StyleSheet, Svg, Circle, Rect } from '@react-pdf/renderer';
import type { CategoryScores, Issue, ScanReport, Score, Severity } from '@/lib/types';

const COLORS = {
  ground: '#F4F6FA',
  surface: '#FFFFFF',
  sunken: '#EDF0F5',
  border: '#DDE1EC',
  ink: '#0A1323',
  ink2: '#47556A',
  ink3: '#8B95A6',
  accent: '#0052CC',
  accentTint: '#EBF0FF',
  pass: '#166534',
  passTint: '#DCFCE7',
  warn: '#92400E',
  warnTint: '#FEF3C7',
  crit: '#991B1B',
  critTint: '#FEE2E2',
};

function scoreColor(score: Score): string {
  if (score === null) return COLORS.ink3;
  if (score >= 80) return COLORS.pass;
  if (score >= 50) return COLORS.warn;
  return COLORS.crit;
}

function scoreTint(score: Score): string {
  if (score === null) return COLORS.sunken;
  if (score >= 80) return COLORS.passTint;
  if (score >= 50) return COLORS.warnTint;
  return COLORS.critTint;
}

function severityColor(severity: Severity): string {
  if (severity === 'critical') return COLORS.crit;
  if (severity === 'warning') return COLORS.warn;
  return COLORS.pass;
}

function severityTint(severity: Severity): string {
  if (severity === 'critical') return COLORS.critTint;
  if (severity === 'warning') return COLORS.warnTint;
  return COLORS.passTint;
}

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 10, color: COLORS.ink, backgroundColor: COLORS.surface },
  h1: { fontSize: 18, fontWeight: 700, marginBottom: 2 },
  h2: { fontSize: 13, fontWeight: 700, marginTop: 18, marginBottom: 8 },
  muted: { color: COLORS.ink3, fontSize: 9 },
  metaRow: { flexDirection: 'row', gap: 14, marginTop: 4 },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    padding: 16,
    borderRadius: 8,
    backgroundColor: COLORS.ground,
    marginTop: 12,
  },
  scoreGrid: { flexDirection: 'row', gap: 10, marginTop: 8 },
  scoreCard: {
    flex: 1,
    padding: 10,
    borderRadius: 6,
    backgroundColor: COLORS.ground,
    border: `1px solid ${COLORS.border}`,
  },
  scoreCardLabel: { fontSize: 8, fontWeight: 700, color: COLORS.ink3, textTransform: 'uppercase', marginBottom: 4 },
  scoreCardValue: { fontSize: 18, fontWeight: 700, marginBottom: 6 },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: COLORS.border },
  summaryBox: {
    padding: 12,
    borderRadius: 6,
    backgroundColor: COLORS.accentTint,
    color: COLORS.ink2,
    lineHeight: 1.5,
    marginTop: 8,
  },
  recCard: {
    padding: 10,
    borderRadius: 6,
    border: `1px solid ${COLORS.border}`,
    marginBottom: 8,
  },
  recTitle: { fontSize: 10.5, fontWeight: 700, marginBottom: 3 },
  recMeta: { fontSize: 8, color: COLORS.ink3, marginTop: 3 },
  issueRow: {
    flexDirection: 'row',
    padding: 8,
    borderRadius: 4,
    marginBottom: 6,
  },
  issueStripe: { width: 3, borderRadius: 2, marginRight: 8 },
  issueTitle: { fontSize: 10, fontWeight: 700, marginBottom: 2 },
  issueDesc: { fontSize: 9, color: COLORS.ink2, lineHeight: 1.4 },
  issuePage: { fontSize: 8, color: COLORS.ink3, marginTop: 3 },
  badge: {
    fontSize: 7,
    fontWeight: 700,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 8,
    textTransform: 'uppercase',
  },
});

function ScoreRing({ score, size = 64 }: { score: Score; size?: number }) {
  const r = (size / 2) * 0.8;
  const cx = size / 2;
  const circumference = 2 * Math.PI * r;
  const progress = circumference * ((score ?? 0) / 100);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={cx} cy={cx} r={r} stroke={scoreTint(score)} strokeWidth={size * 0.11} fill="none" />
        <Circle
          cx={cx}
          cy={cx}
          r={r}
          stroke={scoreColor(score)}
          strokeWidth={size * 0.11}
          fill="none"
          strokeDasharray={`${progress} ${circumference - progress}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cx})`}
        />
      </Svg>
      <View style={{ position: 'absolute', alignItems: 'center' }}>
        <Text style={{ fontSize: size * 0.26, fontWeight: 700, color: scoreColor(score) }}>{score ?? '—'}</Text>
      </View>
    </View>
  );
}

function ScoreBar({ label, score }: { label: string; score: Score }) {
  return (
    <View style={{ marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
        <Text style={{ fontSize: 8, color: COLORS.ink2 }}>{label}</Text>
        <Text style={{ fontSize: 8, fontWeight: 700, color: scoreColor(score) }}>{score ?? 'N/A'}</Text>
      </View>
      <View style={styles.barTrack}>
        <Svg width="100%" height={4}>
          <Rect x={0} y={0} width={`${score ?? 0}%`} height={4} rx={2} fill={scoreColor(score)} />
        </Svg>
      </View>
    </View>
  );
}

function CategoryScoreCard({ label, scores }: { label: string; scores: CategoryScores }) {
  return (
    <View style={styles.scoreCard}>
      <Text style={styles.scoreCardLabel}>{label}</Text>
      <ScoreBar label="Performance" score={scores.performance} />
      <ScoreBar label="SEO" score={scores.seo} />
      <ScoreBar label="Accessibility" score={scores.accessibility} />
      <ScoreBar label="Best Practices" score={scores.bestPractices} />
    </View>
  );
}

function IssueCard({ issue }: { issue: Issue }) {
  return (
    <View style={{ ...styles.issueRow, backgroundColor: severityTint(issue.severity) }} wrap={false}>
      <View style={{ ...styles.issueStripe, backgroundColor: severityColor(issue.severity) }} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Text style={styles.issueTitle}>{issue.title}</Text>
          <Text style={{ ...styles.badge, color: severityColor(issue.severity), backgroundColor: COLORS.surface }}>
            {issue.severity}
          </Text>
        </View>
        <Text style={styles.issueDesc}>{issue.description}</Text>
        {issue.howToFix && <Text style={styles.issueDesc}>Fix: {issue.howToFix}</Text>}
        <Text style={styles.issuePage}>
          {issue.page}
          {issue.estimatedEffort ? ` · ${issue.estimatedEffort}` : ''}
          {issue.difficulty ? ` · ${issue.difficulty}` : ''}
        </Text>
      </View>
    </View>
  );
}

export default function ReportDocument({ report, includeAi }: { report: ScanReport; includeAi: boolean }) {
  const critical = report.issues.filter((i) => i.severity === 'critical');
  const warnings = report.issues.filter((i) => i.severity === 'warning');
  const passed = report.issues.filter((i) => i.severity === 'passed');
  const scanned = new Date(report.createdAt).toLocaleString();
  const duration = `${Math.round(report.durationMs / 1000)}s`;

  return (
    <Document title={`${report.domain} SiteWatch report`}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{report.domain}</Text>
        <Text style={styles.muted}>{report.url}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.muted}>Scanned {scanned}</Text>
          <Text style={styles.muted}>Duration {duration}</Text>
          <Text style={styles.muted}>{report.meta.pagesScanned} pages scanned</Text>
        </View>

        <View style={styles.headerCard}>
          <ScoreRing score={report.scores.overall} size={72} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Overall Health Score</Text>
            <Text style={{ fontSize: 9, color: COLORS.ink2, lineHeight: 1.5 }}>
              {critical.length} critical issue{critical.length === 1 ? '' : 's'}, {warnings.length} warning
              {warnings.length === 1 ? '' : 's'}, and {passed.length} passed check{passed.length === 1 ? '' : 's'}
              {' '}across {report.meta.pagesScanned} page{report.meta.pagesScanned === 1 ? '' : 's'}.
            </Text>
          </View>
        </View>

        <Text style={styles.h2}>Category Scores</Text>
        <View style={styles.scoreGrid}>
          <CategoryScoreCard label="Desktop" scores={report.scores.desktop} />
          <CategoryScoreCard label="Mobile" scores={report.scores.mobile} />
        </View>

        {includeAi && report.aiSummary && (
          <>
            <Text style={styles.h2}>Summary</Text>
            <View style={styles.summaryBox}>
              <Text>{report.aiSummary}</Text>
            </View>
          </>
        )}

        {includeAi && report.recommendations.length > 0 && (
          <>
            <Text style={styles.h2}>Top Recommendations</Text>
            {report.recommendations.map((rec) => (
              <View key={rec.id} style={styles.recCard} wrap={false}>
                <Text style={styles.recTitle}>
                  {rec.priority}. {rec.title}
                </Text>
                <Text style={styles.issueDesc}>{rec.description}</Text>
                <Text style={styles.recMeta}>
                  Impact: {rec.impact}
                  {rec.difficulty ? ` · Difficulty: ${rec.difficulty}` : ''}
                  {rec.estimatedTime ? ` · Est. ${rec.estimatedTime}` : ''}
                </Text>
              </View>
            ))}
          </>
        )}
      </Page>

      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>Issue Details</Text>
        <Text style={styles.muted}>{report.domain}</Text>

        {critical.length > 0 && (
          <>
            <Text style={styles.h2}>Critical Issues ({critical.length})</Text>
            {critical.map((issue) => <IssueCard key={issue.id} issue={issue} />)}
          </>
        )}
        {warnings.length > 0 && (
          <>
            <Text style={styles.h2}>Warnings ({warnings.length})</Text>
            {warnings.map((issue) => <IssueCard key={issue.id} issue={issue} />)}
          </>
        )}
        {passed.length > 0 && (
          <>
            <Text style={styles.h2}>Passed Checks ({passed.length})</Text>
            {passed.map((issue) => <IssueCard key={issue.id} issue={issue} />)}
          </>
        )}
      </Page>
    </Document>
  );
}
