-- Only admins can add members directly. Invitees must use accept_invitation.
DROP POLICY IF EXISTS "members: insert if workspace admin" ON public.workspace_members;
CREATE POLICY "members: insert if workspace admin"
  ON public.workspace_members FOR INSERT TO authenticated
  WITH CHECK (
    public.is_workspace_admin(workspace_id, (SELECT auth.uid()))
    AND role <> 'owner'
  );

-- Personal settings are still editable by members. Workspace and user identity
-- are immutable, and role changes are reserved for admins of that workspace.
CREATE FUNCTION public.guard_workspace_member_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (
    NEW.id IS DISTINCT FROM OLD.id
    OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
    OR (
      NEW.role IS DISTINCT FROM OLD.role
      AND (
        OLD.role = 'owner'
        OR NEW.role = 'owner'
        OR NOT public.is_workspace_admin(OLD.workspace_id, (SELECT auth.uid()))
      )
    )
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para cambiar esta membresía' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_workspace_member_update
  BEFORE UPDATE ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_workspace_member_update();

REVOKE EXECUTE ON FUNCTION public.guard_workspace_member_update() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "invitations: update if invited" ON public.invitations;
DROP FUNCTION IF EXISTS public.invitation_original(uuid);

DROP POLICY IF EXISTS "invitations: select if invited" ON public.invitations;
CREATE POLICY "invitations: select if invited"
  ON public.invitations FOR SELECT TO authenticated
  USING (lower(btrim(email)) = (SELECT lower(btrim(auth.jwt() ->> 'email'))));

CREATE POLICY "invitations: delete pending if invited or workspace admin"
  ON public.invitations FOR DELETE TO authenticated
  USING (
    accepted_at IS NULL AND (
      lower(btrim(email)) = (SELECT lower(btrim(auth.jwt() ->> 'email')))
      OR public.is_workspace_admin(workspace_id, (SELECT auth.uid()))
    )
  );

CREATE FUNCTION public.accept_invitation(p_invitation_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_invitation public.invitations%ROWTYPE;
  v_workspace_name text;
  v_full_name text;
BEGIN
  SELECT lower(btrim(u.email)) INTO v_email
  FROM auth.users AS u
  WHERE u.id = v_user_id AND u.email_confirmed_at IS NOT NULL;

  IF v_email IS NULL OR v_email = '' THEN
    RETURN NULL;
  END IF;

  SELECT i.* INTO v_invitation
  FROM public.invitations AS i
  WHERE i.id = p_invitation_id
    AND lower(btrim(i.email)) = v_email
    AND i.role <> 'owner'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Serialize accepts in the same workspace before the member quota is checked.
  SELECT w.name INTO v_workspace_name
  FROM public.workspaces AS w
  WHERE w.id = v_invitation.workspace_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members AS m
    WHERE m.workspace_id = v_invitation.workspace_id AND m.user_id = v_user_id
  ) THEN
    -- A consumed link cannot restore membership after a removal.
    IF v_invitation.accepted_at IS NOT NULL THEN
      RETURN NULL;
    END IF;

    INSERT INTO public.workspace_members (workspace_id, user_id, role, member_type)
    VALUES (v_invitation.workspace_id, v_user_id, v_invitation.role, v_invitation.member_type)
    ON CONFLICT (workspace_id, user_id) DO NOTHING;

    -- Membership is valid even if the separate assignee quota is exhausted.
    BEGIN
      SELECT nullif(btrim(p.full_name), '') INTO v_full_name
      FROM public.profiles AS p
      WHERE p.id = v_user_id;

      INSERT INTO public.assignees (workspace_id, name, linked_user_id)
      SELECT
        v_invitation.workspace_id,
        coalesce(v_full_name, nullif(split_part(v_email, '@', 1), ''), 'Miembro'),
        v_user_id
      WHERE NOT EXISTS (
        SELECT 1 FROM public.assignees AS a
        WHERE a.workspace_id = v_invitation.workspace_id AND a.linked_user_id = v_user_id
      );
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'prio_plan_limit:assignees' THEN
        RAISE;
      END IF;
    END;
  END IF;

  UPDATE public.invitations
  SET accepted_at = now()
  WHERE id = v_invitation.id AND accepted_at IS NULL;

  RETURN v_workspace_name;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.accept_invitation(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_invitation(uuid) TO authenticated;
