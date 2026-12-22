import { format } from "date-fns";
import type { Activity, BoardMember, List } from "@/lib/types";

const q = (v: unknown) => `"${String(v ?? "")}"`;

/**
 * Human text for an activity row. `withCard` adds the card title (board feed);
 * in the card modal the card is implied ("this card").
 */
export function describeActivity(
  a: Activity,
  lists: Record<string, List>,
  members: Record<string, BoardMember>,
  withCard = false,
): string {
  const d = a.data ?? {};
  const card = withCard ? q(d.title) : "this card";
  const listName = (id: unknown) => q(lists[String(id)]?.title ?? "a list");
  const memberName = (id: unknown) => {
    const m = members[String(id)];
    return m?.profile?.full_name ?? m?.profile?.email ?? "someone";
  };

  switch (a.type) {
    case "card_created":
      return `added ${card} to ${listName(d.list_id)}`;
    case "card_moved":
      return `moved ${card} from ${listName(d.from_list)} to ${listName(d.to_list)}`;
    case "card_archived":
      return `archived ${card}`;
    case "card_restored":
      return `restored ${card}`;
    case "card_renamed":
      return withCard ? `renamed ${q(d.from)} to ${q(d.to)}` : `renamed this card from ${q(d.from)}`;
    case "card_due_changed":
      return d.due_date
        ? `set the due date of ${card} to ${format(new Date(String(d.due_date)), "d MMM yyyy, HH:mm")}`
        : `removed the due date from ${card}`;
    case "card_completed":
      return `marked ${card} as complete`;
    case "card_uncompleted":
      return `marked ${card} as incomplete`;
    case "card_due_completed":
      return `marked the due date on ${card} complete`;
    case "comment_added":
      return withCard ? `commented on a card: ${q(d.excerpt)}` : `commented`;
    case "attachment_added":
      return `attached ${q(d.filename)}${withCard ? "" : " to this card"}`;
    case "list_created":
      return `added list ${q(d.title)}`;
    case "list_archived":
      return `archived list ${q(d.title)}`;
    case "list_restored":
      return `restored list ${q(d.title)}`;
    case "member_added":
      return `added ${memberName(d.user_id)} to this board`;
    case "member_removed":
      return `removed ${memberName(d.user_id)} from this board`;
    case "chat_cleared":
      return "cleared the board chat";
    case "chat_retention_changed":
      return d.days ? `set chat messages to be deleted after ${d.days} days` : "turned off automatic chat deletion";
    default:
      return a.type.replace(/_/g, " ");
  }
}
