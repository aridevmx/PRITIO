import { supabase } from "@/lib/supabase";
import { mapInvitation } from "@/lib/mappers";
import type { Invitation, InvitationRow, MemberType, WorkspaceRole } from "@/types";

export async function createInvitation(
  workspaceId: string,
  email: string,
  role: WorkspaceRole,
  memberType?: MemberType | null,
): Promise<Invitation> {
  const user = (await supabase.auth.getUser()).data.user;
  if (!user) throw new Error("Not authenticated");

  const { data, error } = await supabase
    .from("invitations")
    .insert({
      workspace_id: workspaceId,
      email: email.toLowerCase().trim(),
      role,
      member_type: memberType ?? null,
      invited_by: user.id,
    })
    .select()
    .single();

  if (error) throw error;
  return mapInvitation(data as InvitationRow);
}

export async function listInvitations(workspaceId: string): Promise<Invitation[]> {
  const { data, error } = await supabase
    .from("invitations")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data as InvitationRow[]).map(mapInvitation);
}

export async function listMyPendingInvitations(): Promise<Invitation[]> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user?.email) return [];

  const { data, error } = await supabase
    .from("invitations")
    .select("*")
    .is("accepted_at", null)
    .order("created_at", { ascending: false });

  if (error) throw error;

  const email = user.user.email.trim().toLowerCase();
  return (data as InvitationRow[])
    .filter((row) => row.email.trim().toLowerCase() === email)
    .map(mapInvitation);
}

export async function acceptInvitation(invitationId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("accept_invitation", {
    p_invitation_id: invitationId,
  });
  if (error?.code === "22P02") return null;
  if (error) throw new Error(error.message);
  return data as string | null;
}

export async function cancelInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase
    .from("invitations")
    .delete()
    .eq("id", invitationId)
    .select("id")
    .single();

  if (error) throw error;
}

export const rejectInvitation = cancelInvitation;

export async function checkEmailHasInvitation(email: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("check_email_has_invitation", {
    p_email: email.toLowerCase().trim(),
  });

  if (error) throw error;
  return data as boolean;
}

export async function sendInvitationEmail(invitationId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke("send-invite", {
      body: { invitationId },
    });
    if (error) throw error;
    return (data as { sent: boolean })?.sent ?? false;
  } catch {
    return false;
  }
}
