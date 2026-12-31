-- This migration shared a version with 0029_task_reminders.
-- Create user_filters table for custom Gmail-like filters
CREATE TABLE IF NOT EXISTS public.user_filters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  conditions JSONB NOT NULL DEFAULT '[]',
  actions JSONB NOT NULL DEFAULT '[]',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.user_filters ENABLE ROW LEVEL SECURITY;

-- Users can manage their own filters
DROP POLICY IF EXISTS "Users manage own filters" ON public.user_filters;
CREATE POLICY "Users manage own filters" ON public.user_filters
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_filters TO authenticated;

-- Index for faster queries
CREATE INDEX IF NOT EXISTS idx_user_filters_user_id ON public.user_filters(user_id);
CREATE INDEX IF NOT EXISTS idx_user_filters_workspace_id ON public.user_filters(workspace_id);