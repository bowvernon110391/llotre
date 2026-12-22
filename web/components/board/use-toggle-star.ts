import { useBoard } from "@/lib/store/board-store";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errors";

/** My star on this board + optimistic toggle (shared by the toolbar and the mobile drawer). */
export function useToggleStar() {
  const boardId = useBoard((s) => s.board.id);
  const starred = useBoard((s) => s.starred);
  const setStarred = useBoard((s) => s.setStarred);

  async function toggle() {
    const on = !starred;
    setStarred(on);
    const supabase = getSupabaseBrowser();
    const { error } = on
      ? await supabase.from("board_stars").insert({ board_id: boardId })
      : await supabase.from("board_stars").delete().eq("board_id", boardId);
    if (error) {
      setStarred(!on);
      toast(`Couldn't update star: ${friendlyError(error)}`, "error");
    }
  }

  return [starred, toggle] as const;
}
