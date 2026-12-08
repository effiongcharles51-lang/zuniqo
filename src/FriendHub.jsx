import { useCallback, useEffect, useState } from "react";
import { Bell, Check, X, Send, Users } from "lucide-react";
import { supabase } from "./supabase";

const GAME_NAMES = {
  chess: "Chess",
  checkers: "Checkers",
  tictactoe: "Tic-Tac-Toe",
};

export default function FriendHub({ user, onOpenMatch, startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const [items, setItems] = useState([]);
  const [username, setUsername] = useState("");
  const [gameId, setGameId] = useState("chess");
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!user?.id) return;
    const { data, error: queryError } = await supabase
      .from("zuniqo_friend_invites")
      .select(
        "id,sender_id,recipient_id,game_id,status,room_code,board_match_id,created_at,expires_at",
      )
      .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
      .order("created_at", { ascending: false })
      .limit(30);
    if (!queryError) setItems(data || []);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return undefined;

    let active = true;
    void refresh();

    const timer = window.setInterval(() => {
      if (active) void refresh();
    }, 5000);

    // A unique channel name prevents reuse of an old subscribed channel.
    const channel = supabase
      .channel(`zuniqo-friend-invites-${user.id}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "zuniqo_friend_invites",
        },
        () => {
          if (active) void refresh();
        },
      )
      .subscribe();

    return () => {
      active = false;
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [user?.id, refresh]);

  const pending = items.filter(
    (item) => item.recipient_id === user?.id && item.status === "pending",
  );

  async function sendInvite(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusyId("send");
    try {
      const { error: rpcError } = await supabase.rpc(
        "zuniqo_send_friend_invite",
        {
          p_username: username.trim().replace(/^@/, ""),
          p_game_id: gameId,
        },
      );
      if (rpcError) throw rpcError;
      setUsername("");
      setMessage(
        "Invitation sent. Your friend will see it in their notifications.",
      );
      await refresh();
    } catch (e) {
      setError(e.message || "Could not send invitation.");
    } finally {
      setBusyId("");
    }
  }

  async function respond(invite, accept) {
    setBusyId(invite.id);
    setError("");
    setMessage("");
    try {
      const { data, error: rpcError } = await supabase.rpc(
        "zuniqo_respond_friend_invite",
        {
          p_invite_id: invite.id,
          p_accept: accept,
        },
      );
      if (rpcError) throw rpcError;
      await refresh();
      if (accept && data?.status === "accepted") {
        setMessage(
          `${GAME_NAMES[data.game_id]} invitation accepted. Opening your practice match.`,
        );
        onOpenMatch?.(data);
      } else setMessage("Invitation declined.");
    } catch (e) {
      setError(e.message || "Could not respond to invitation.");
    } finally {
      setBusyId("");
    }
  }

  async function openAccepted(item) {
    if (item.game_id === "tictactoe" && item.room_code)
      onOpenMatch?.({
        status: "accepted",
        game_id: item.game_id,
        room_code: item.room_code,
      });
    else if (item.board_match_id)
      onOpenMatch?.({
        status: "accepted",
        game_id: item.game_id,
        match_id: item.board_match_id,
      });
  }

  return (
    <div className="friend-hub">
      <button
        className="friend-bell"
        onClick={() => {
          setOpen((v) => !v);
          setMessage("");
          setError("");
        }}
        aria-label="Friend invitations"
      >
        <Bell size={18} />
        {pending.length > 0 && (
          <span>{pending.length > 9 ? "9+" : pending.length}</span>
        )}
      </button>
      {open && (
        <div className="friend-popover">
          <div className="friend-popover-head">
            <div>
              <span className="eyebrow">ZUNIQO SOCIAL</span>
              <h3>FRIENDS & INVITES</h3>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close">
              <X size={17} />
            </button>
          </div>
          <form className="friend-invite-form" onSubmit={sendInvite}>
            <label>INVITE BY USERNAME</label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Friend's ZUNIQO username"
              required
              maxLength={24}
            />
            <div className="friend-invite-row">
              <select
                value={gameId}
                onChange={(e) => setGameId(e.target.value)}
              >
                <option value="chess">Chess</option>
                <option value="checkers">Checkers</option>
                <option value="tictactoe">Tic-Tac-Toe</option>
              </select>
              <button type="submit" disabled={!!busyId}>
                <Send size={14} /> {busyId === "send" ? "SENDING" : "INVITE"}
              </button>
            </div>
          </form>
          <div className="friend-invite-list">
            <strong>INCOMING INVITATIONS</strong>
            {pending.length === 0 ? (
              <p className="friend-empty">No new invitations.</p>
            ) : (
              pending.map((item) => (
                <div className="friend-invite-item" key={item.id}>
                  <div>
                    <b>{GAME_NAMES[item.game_id] || item.game_id}</b>
                    <small>
                      Friend invitation ·{" "}
                      {new Date(item.created_at).toLocaleString()}
                    </small>
                  </div>
                  <div className="friend-invite-actions">
                    <button
                      disabled={!!busyId}
                      onClick={() => respond(item, true)}
                      aria-label="Accept"
                    >
                      <Check size={16} />
                    </button>
                    <button
                      disabled={!!busyId}
                      onClick={() => respond(item, false)}
                      aria-label="Decline"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="friend-invite-list">
            <strong>ACCEPTED MATCHES</strong>
            {items
              .filter(
                (item) =>
                  item.status === "accepted" &&
                  (item.sender_id === user?.id ||
                    item.recipient_id === user?.id),
              )
              .slice(0, 5)
              .map((item) => (
                <button
                  className="friend-accepted"
                  key={item.id}
                  onClick={() => openAccepted(item)}
                >
                  <Users size={15} />
                  <span>{GAME_NAMES[item.game_id]} · Open practice match</span>
                  <b>OPEN ↗</b>
                </button>
              ))}
          </div>
          {message && <p className="friend-feedback">{message}</p>}
          {error && <p className="friend-error">{error}</p>}
          <small className="friend-footnote">
            Friend matches are practice only. They do not award Competitive XP.
          </small>
        </div>
      )}
    </div>
  );
}
