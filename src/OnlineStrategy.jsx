import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";

const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function getWinner(board = {}) {
  for (const [a,b,c] of lines) {
    const first = board[String(a)];
    if (first && first === board[String(b)] && first === board[String(c)]) return first;
  }
  return null;
}
function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}
function rowFromRpc(data) {
  return Array.isArray(data) ? data[0] : data;
}

export default function OnlineStrategy({ user, competitive = false, initialRoomCode = "" }) {
  const [codeInput, setCodeInput] = useState("");
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [room, setRoom] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const userId = user?.id || user?.uid;
  const playerName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.displayName || user?.email?.split("@")[0] || "Player";

  useEffect(() => {
    if (!roomCode || !userId) { setRoom(null); return undefined; }
    let active = true;
    const loadRoom = async () => {
      const { data, error: loadError } = await supabase
        .from("zuniqo_strategy_rooms")
        .select("*")
        .eq("room_code", roomCode)
        .single();
      if (!active) return;
      if (loadError) setError(loadError.message || "Could not load the room.");
      else setRoom(data);
    };
    void loadRoom();
    const channel = supabase.channel(`zuniqo-strategy-${roomCode}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "zuniqo_strategy_rooms", filter: `room_code=eq.${roomCode}`,
      }, (payload) => {
        if (active && payload.new) setRoom(payload.new);
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" && active) setError("Live updates are unavailable. Check that Realtime is enabled for strategy rooms.");
      });
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [roomCode, userId]);

  const mark = room?.host_uid === userId ? "X" : "O";
  const opponentName = room?.host_uid === userId ? room?.guest_name : room?.host_name;
  const winner = useMemo(() => room ? getWinner(room.board || {}) : null, [room]);
  const isDraw = Boolean(room && !winner && Object.values(room.board || {}).every(Boolean));
  const myTurn = room?.turn_uid === userId && room?.status === "active" && !winner && !isDraw;

  async function createRoom() {
    if (!userId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      let created = null;
      for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
        const { data, error: rpcError } = await supabase.rpc("zuniqo_strategy_create_room", {
          p_room_code: makeCode(), p_host_name: playerName,
          p_match_mode: competitive ? "ranked" : "practice",
        });
        if (!rpcError) created = rowFromRpc(data);
        else if (!/duplicate key|already exists/i.test(rpcError.message || "")) throw rpcError;
      }
      if (!created?.room_code) throw new Error("Could not create a unique room. Try again.");
      setRoomCode(created.room_code);
      setRoom(created);
      setNotice("Room created. Share the code with your opponent.");
    } catch (e) { setError(e.message || "Could not create a room."); }
    finally { setBusy(false); }
  }

  async function joinRoom() {
    if (!userId) return;
    const code = codeInput.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) { setError("Enter the six-character room code."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: rpcError } = await supabase.rpc("zuniqo_strategy_join_room", {
        p_room_code: code, p_guest_name: playerName,
      });
      if (rpcError) throw rpcError;
      const joined = rowFromRpc(data);
      if (!joined?.room_code) throw new Error("The room could not be joined.");
      setRoomCode(joined.room_code);
      setRoom(joined);
    } catch (e) { setError(e.message || "Could not join the room."); }
    finally { setBusy(false); }
  }

  async function makeMove(index) {
    if (!room || !myTurn || room.board?.[String(index)]) return;
    setError("");
    const { data, error: rpcError } = await supabase.rpc("zuniqo_strategy_make_move", {
      p_room_code: roomCode, p_cell_index: index,
    });
    if (rpcError) setError(rpcError.message || "Your move could not be saved.");
    else {
      const updated = rowFromRpc(data);
      if (updated) setRoom(updated);
    }
  }

  return <section className="online-arena">
    {!roomCode ? <>
      <div className="online-intro">
        <span className="practice-pill">{competitive ? "RANKED ONLINE MATCH" : "LIVE SUPABASE MATCH"}</span>
        <h4>PLAY FROM TWO DIFFERENT DEVICES.</h4>
        <p>{competitive ? "Create a ranked room and share its code, or join another player. The server records verified wins, losses and draws in your monthly XP." : "Create a room and share its code, or enter a friend's code to join. Both players need a ZUNIQO account."}</p>
      </div>
      <div className="online-actions">
        <button className="primary-button" onClick={createRoom} disabled={busy || !userId}>{busy ? "CREATING..." : "CREATE MATCH ↗"}</button>
        <div className="online-join">
          <input value={codeInput} onChange={(e) => setCodeInput(e.target.value.toUpperCase().slice(0,6))} placeholder="6-CHARACTER CODE" maxLength={6} aria-label="Room code" />
          <button className="secondary-button" onClick={joinRoom} disabled={busy || !userId}>JOIN ROOM</button>
        </div>
      </div>
    </> : <>
      <div className="online-room-head">
        <div><span className="eyebrow">STRATEGY WARS / ONLINE ROOM</span><h4>{roomCode}</h4></div>
        <button className="secondary-button" onClick={() => { setRoomCode(""); setCodeInput(""); setError(""); setNotice(""); }}>LEAVE ROOM</button>
      </div>
      <div className="online-players">
        <div className={room?.turn_uid === room?.host_uid && !winner && !isDraw ? "online-player active" : "online-player"}><b>X</b><span>{room?.host_name || "PLAYER 1"}<small>HOST</small></span></div>
        <div className={room?.turn_uid === room?.guest_uid && !winner && !isDraw ? "online-player active" : "online-player"}><b>O</b><span>{room?.guest_name || "WAITING FOR PLAYER"}<small>GUEST</small></span></div>
      </div>
      {room?.status === "waiting" ? <div className="online-waiting"><span className="live-dot" /> WAITING FOR AN OPPONENT — SHARE ROOM CODE <strong>{roomCode}</strong></div> : <>
        <div className="online-status">{winner ? `${winner === "X" ? room.host_name : room.guest_name} WINS!` : isDraw ? "MATCH DRAWN" : myTurn ? "YOUR TURN" : `${opponentName || "OPPONENT"} IS THINKING...`}</div>
        <div className="tic-board online-board">{Array.from({length:9},(_,i)=><button key={i} className={room?.board?.[String(i)] ? `mark-${room.board[String(i)].toLowerCase()}` : ""} disabled={!myTurn || !!room?.board?.[String(i)]} onClick={() => makeMove(i)}>{room?.board?.[String(i)] || ""}</button>)}</div>
        <p className="arena-hint">{winner || isDraw
          ? (competitive
              ? (isDraw ? "Match drawn. +5 monthly Competitive XP awarded to each player." : room?.winner_uid === userId ? "Victory. +20 monthly Competitive XP awarded." : "Match complete. +1 monthly Competitive XP awarded for completing the match.")
              : "This match is complete. Leave the room to start another.")
          : `You are ${mark}. Moves sync live between both devices.`}</p>
      </>}
    </>}
    {notice && <p className="online-notice">{notice}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}
    <p className="disclaimer">{competitive ? "Ranked results are verified by Supabase and added to the shared monthly Competitive XP leaderboard. Practice scores are never included." : "Casual online matches do not affect Competitive XP."}</p>
  </section>;
}
