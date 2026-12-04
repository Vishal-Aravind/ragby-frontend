import { redirect } from "next/navigation";
import { getProjectForRequest } from "@/lib/get-project-for-request";
import { hasProjectTabAccess } from "@/lib/project-access";
import RemindersTab from "./RemindersTab";

export default async function RemindersPage({ params }) {
  const { projectId } = await params;
  const { project } = await getProjectForRequest(projectId);
  if (!project) redirect("/dashboard");
  if (!hasProjectTabAccess(project, "reminders")) redirect(`/dashboard/${projectId}`);
  return <RemindersTab project={project} />;
}
