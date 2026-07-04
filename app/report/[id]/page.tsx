import ReportClient from './ReportClient';

export default async function ReportPage({
  params,
}: PageProps<'/report/[id]'>) {
  const { id } = await params;
  return <ReportClient id={id} />;
}
