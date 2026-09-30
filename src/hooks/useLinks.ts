import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  tenantDelete,
  tenantInsert,
  tenantSelect,
  tenantUpdate,
  tenantUpsert,
} from "@/lib/tenantDb";
import type { Database } from "@/integrations/supabase/types";

type Link = Database["public"]["Tables"]["links"]["Row"];
type LinkInsert = Database["public"]["Tables"]["links"]["Insert"];

export function useLinks() {
  return useQuery({
    queryKey: ["links"],
    queryFn: async () => {
      const { data, error } = await tenantSelect("links").order("sort_order", {
        ascending: true,
      });
      if (error) throw error;
      return data as Link[];
    },
  });
}

export function useSiteSettings() {
  return useQuery({
    queryKey: ["site_settings"],
    queryFn: async () => {
      const { data, error } = await tenantSelect("site_settings");
      if (error) throw error;
      const settings: Record<string, string> = {};
      data.forEach((s) => (settings[s.key] = s.value));
      return settings;
    },
  });
}

export function useIsAdmin() {
  return useQuery({
    queryKey: ["is_admin"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return false;
      // Admin ist man nur für den eigenen Mandanten — eine Admin-Rolle in
      // einer anderen Instanz zählt hier nicht.
      const { data } = await tenantSelect("user_roles")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();
      return !!data;
    },
  });
}

export function useUpsertLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (link: LinkInsert & { id?: string }) => {
      if (link.id) {
        const { error } = await tenantUpdate("links", link).eq("id", link.id);
        if (error) throw error;
      } else {
        const { error } = await tenantInsert("links", link);
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["links"] }),
  });
}

export function useDeleteLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await tenantDelete("links").eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["links"] }),
  });
}

export function useUpdateLinksOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (updates: Link[]) => {
      const { error } = await tenantUpsert("links", updates);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["links"] }),
  });
}

export function useUpdateSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      // Try update first, insert if not exists
      const { data } = await tenantUpdate("site_settings", { value })
        .eq("key", key)
        .select();
      if (!data || data.length === 0) {
        const { error } = await tenantInsert("site_settings", { key, value });
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["site_settings"] }),
  });
}
