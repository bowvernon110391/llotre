import "server-only";
import { redirect } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase/server";

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: "admin" | "member";
  status: "pending" | "approved" | "rejected";
  animate_backgrounds: boolean;
};

/** Current user's profile from the DB (source of truth; JWT claims may be stale). */
export async function getProfile(): Promise<Profile | null> {
  const supabase = await getSupabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return null;
  const { data } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url, role, status, animate_backgrounds")
    .eq("id", uid)
    .maybeSingle();
  return (data as Profile | null) ?? null;
}

/** For pages that need an approved user. Redirects otherwise. */
export async function requireApproved(): Promise<Profile> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  if (profile.status !== "approved") redirect("/pending");
  return profile;
}

export async function requireAdmin(): Promise<Profile> {
  const profile = await requireApproved();
  if (profile.role !== "admin") redirect("/boards");
  return profile;
}
