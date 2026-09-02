import { NotebookEditor } from "@/features/notebooks/components/NotebookEditor";

export default async function NotebookDetailPage({ params }: { params: Promise<{ notebookId: string }> }) {
  const { notebookId } = await params;
  return <NotebookEditor notebookId={notebookId} />;
}
