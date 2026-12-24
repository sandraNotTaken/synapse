import { redirect } from "next/navigation";
import TopicWorkspace from "@/components/dashboard/topic-workspace";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

interface Props {
  params: Promise<{
    topicId: string;
  }>;
}

export default async function TopicPage({ params }: Props) {
  const session = await auth();

  if (!session?.user?.email) {
    redirect("/login");
  }

  const { topicId } = await params;

  const topic = await prisma.topic.findFirst({
    where: {
      id: topicId,
      course: {
        user: {
          email: session.user.email,
        },
      },
    },
    include: {
      course: true,
      attachments: {
        where: {
          inLibrary: true,
        },
        orderBy: {
          createdAt: "desc",
        },
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          size: true,
          extractedText: true,
          createdAt: true,
        },
      },
    },
  });

  if (!topic) {
    redirect("/dashboard");
  }

  const initialAttachments = topic.attachments.map((att) => ({
    id: att.id,
    fileName: att.fileName,
    mimeType: att.mimeType,
    size: att.size,
    url: `/api/uploads/${att.id}`,
    hasExtractedText: Boolean(att.extractedText),
    createdAt: att.createdAt.toISOString(),
  }));

  return (
    <TopicWorkspace
      topicId={topic.id}
      initialContent={topic.content ?? ""}
      topicTitle={topic.title}
      courseId={topic.courseId}
      courseTitle={topic.course.title}
      initialAttachments={initialAttachments}
    />
  );
}