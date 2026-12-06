import { redirect } from "next/navigation";

export default function PrivateWorkspaceRedirect() {
  redirect("/my-submissions");
}
