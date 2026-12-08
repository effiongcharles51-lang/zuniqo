import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Chess } from 'npm:chess.js@1.4.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' },
});
const initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

type Match = {
  id: string; game_id: 'chess' | 'checkers'; player1_id: string; player2_id: string;
  player1_name: string; player2_name: string; status: string; current_turn_user_id: string;
  fen: string | null; board_state: any; move_history: any[]; forced_piece: any;
  winner_id: string | null; is_draw: boolean; version: number;
};

function checkersMoves(board: string[][], color: 'r' | 'b', onlyFrom?: [number, number]) {
  const moves: Array<{ from: [number, number]; to: [number, number]; capture: boolean; jumped?: [number, number] }> = [];
  const dirs = color === 'r' ? [[-1,-1],[-1,1]] : [[1,-1],[1,1]];
  const coords: Array<[number,number]> = [];
  if (onlyFrom) coords.push(onlyFrom);
  else for (let r=0;r<8;r++) for (let c=0;c<8;c++) if (board[r][c]?.toLowerCase() === color) coords.push([r,c]);
  for (const [r,c] of coords) {
    const piece = board[r][c]; if (!piece || piece.toLowerCase() !== color) continue;
    const steps = piece === piece.toUpperCase() ? [...dirs, ...dirs.map(([dr,dc])=>[-dr,-dc])] : dirs;
    for (const [dr,dc] of steps) {
      const r1=r+dr,c1=c+dc,r2=r+2*dr,c2=c+2*dc;
      if (r1>=0&&r1<8&&c1>=0&&c1<8&&r2>=0&&r2<8&&c2>=0&&c2<8
        && board[r1][c1] && board[r1][c1].toLowerCase() !== color && !board[r2][c2]) {
        moves.push({from:[r,c],to:[r2,c2],capture:true,jumped:[r1,c1]});
      }
    }
  }
  const captures = moves.filter(m=>m.capture);
  if (captures.length) return captures;
  if (onlyFrom) return [];
  for (const [r,c] of coords) {
    const piece=board[r][c]; if(!piece) continue;
    const steps=piece===piece.toUpperCase()?[...dirs,...dirs.map(([dr,dc])=>[-dr,-dc])]:dirs;
    for(const [dr,dc] of steps){const nr=r+dr,nc=c+dc;if(nr>=0&&nr<8&&nc>=0&&nc<8&&!board[nr][nc])moves.push({from:[r,c],to:[nr,nc],capture:false});}
  }
  return moves;
}

function applyCheckersMove(match: Match, userId: string, from: [number,number], to: [number,number]) {
  const state = structuredClone(match.board_state || {});
  const board: string[][] = state.board;
  if (!Array.isArray(board) || board.length!==8 || board.some(row=>!Array.isArray(row)||row.length!==8)) throw new Error('Invalid Checkers board state.');
  const color = userId === match.player1_id ? 'r' : 'b';
  if (state.turn !== color) throw new Error('It is not your turn.');
  const forced = match.forced_piece as [number,number] | null;
  if (forced && (forced[0]!==from[0] || forced[1]!==from[1])) throw new Error('Continue the multiple-jump with the same piece.');
  const all = checkersMoves(board,color,forced || undefined);
  const chosen = all.find(m=>m.from[0]===from[0]&&m.from[1]===from[1]&&m.to[0]===to[0]&&m.to[1]===to[1]);
  if (!chosen) throw new Error('Illegal Checkers move. Captures are mandatory.');
  const piece=board[from[0]][from[1]];
  board[from[0]][from[1]]=''; board[to[0]][to[1]]=piece;
  if(chosen.jumped) board[chosen.jumped[0]][chosen.jumped[1]]='';
  let promoted=false;
  if(piece==='r'&&to[0]===0){board[to[0]][to[1]]='R';promoted=true;}
  if(piece==='b'&&to[0]===7){board[to[0]][to[1]]='B';promoted=true;}
  const nextHistory=[...(match.move_history||[]),{from,to,capture:chosen.capture,promotion:promoted,by:userId}];
  const continuation=chosen.capture&&!promoted?checkersMoves(board,color,to).filter(m=>m.capture):[];
  const nextTurn=continuation.length?color:(color==='r'?'b':'r');
  state.turn=nextTurn;
  state.halfmove=chosen.capture?0:(Number(state.halfmove||0)+1);
  const other=nextTurn;
  const opponentPieces=board.flat().filter(p=>p&&p.toLowerCase()===other).length;
  const opponentMoves=checkersMoves(board,other);
  const draw=state.halfmove>=80;
  const winner=opponentPieces===0||opponentMoves.length===0?userId:null;
  const terminal=Boolean(winner)||draw;
  const nextPlayer=nextTurn==='r'?match.player1_id:match.player2_id;
  return {
    board_state:state, move_history:nextHistory,
    forced_piece:continuation.length?to:null,
    current_turn_user_id:continuation.length?userId:nextPlayer,
    status:terminal?'completed':'active', winner_id:winner, is_draw:draw&&!winner,
    result_type:terminal?(draw&&!winner?'draw':'checkers_win'):null,
    finished_at:terminal?new Date().toISOString():null,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) return json({ error: 'Sign in first.' }, 401);
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) return json({ error: 'Your session is invalid. Sign in again.' }, 401);
    const user = authData.user;
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json();
    const action = String(body.action || '');

    if (action === 'join') {
      const gameId = String(body.game_id || '');
      if (!['chess','checkers'].includes(gameId)) return json({ error: 'Unsupported board game.' }, 400);
      const { data, error } = await userClient.rpc('zuniqo_board_join_queue', { p_game_id: gameId });
      if (error) throw error;
      return json(data);
    }
    if (action === 'queue_status') {
      const gameId = String(body.game_id || '');
      const { data, error } = await userClient.rpc('zuniqo_board_queue_status', { p_game_id: gameId });
      if (error) throw error;
      return json(data);
    }
    if (action === 'cancel_queue') {
      const { data, error } = await userClient.rpc('zuniqo_board_cancel_queue');
      if (error) throw error;
      return json(data);
    }

    const matchId = String(body.match_id || '');
    if (!matchId) return json({ error: 'Match ID is required.' }, 400);
    const { data: match, error: matchError } = await admin.from('zuniqo_board_matches').select('*').eq('id',matchId).maybeSingle();
    if (matchError) throw matchError;
    if (!match || ![match.player1_id,match.player2_id].includes(user.id)) return json({ error: 'Match not found.' }, 404);

    if (action === 'get_match') {
      if (match.status === 'completed' && match.match_mode !== 'practice') {
        const { error } = await admin.rpc('zuniqo_award_board_match',{p_match_id:match.id});
        if (error) throw error;
      }
      return json({ match });
    }
    if (action === 'resign') {
      if (match.status !== 'active') return json({ error: 'Match is already finished.' }, 409);
      const opponent = user.id === match.player1_id ? match.player2_id : match.player1_id;
      const { data: updated, error } = await admin.from('zuniqo_board_matches').update({
        status:'completed', winner_id:opponent, is_draw:false, result_type:'resign', abandoned_by:user.id,
        finished_at:new Date().toISOString(), version:match.version+1, updated_at:new Date().toISOString(),
      }).eq('id',match.id).eq('version',match.version).eq('status','active').select().maybeSingle();
      if (error) throw error;
      if (!updated) return json({ error: 'The match changed. Refresh the board.' }, 409);
      if (match.match_mode !== 'practice') {
        const { error: awardError } = await admin.rpc('zuniqo_award_board_match',{p_match_id:match.id});
        if (awardError) throw awardError;
      }
      return json({ match:updated });
    }
    if (action !== 'move') return json({ error: 'Unknown action.' }, 400);
    if (match.status !== 'active') return json({ error: 'Match is already finished.' }, 409);
    if (match.current_turn_user_id !== user.id) return json({ error: 'Wait for your turn.' }, 403);

    let patch: Record<string,unknown>;
    if (match.game_id === 'chess') {
      const chess = new Chess(match.fen || initialFen);
      const from=String(body.from||''), to=String(body.to||'');
      const promotion=body.promotion?String(body.promotion).toLowerCase():undefined;
      const color=user.id===match.player1_id?'w':'b';
      if (chess.turn()!==color) return json({error:'It is not your turn.'},403);
      let move;
      try { move=chess.move({from,to,...(promotion?{promotion}:{})}); }
      catch { return json({error:'Illegal chess move.'},400); }
      if (!move) return json({error:'Illegal chess move.'},400);
      const terminal=chess.isGameOver();
      const draw=terminal&&!chess.isCheckmate();
      const winner=chess.isCheckmate()?(user.id):null;
      patch={fen:chess.fen(),move_history:[...(match.move_history||[]),{san:move.san,uci:`${move.from}${move.to}${move.promotion||''}`,by:user.id}],current_turn_user_id:terminal?match.current_turn_user_id:(chess.turn()==='w'?match.player1_id:match.player2_id),status:terminal?'completed':'active',winner_id:winner,is_draw:draw,result_type:terminal?(winner?'checkmate':'draw'):null,finished_at:terminal?new Date().toISOString():null};
    } else {
      const from=body.from, to=body.to;
      if(!Array.isArray(from)||!Array.isArray(to)||from.length!==2||to.length!==2||![...from,...to].every(Number.isInteger)) return json({error:'Use [row,column] coordinates.'},400);
      patch=applyCheckersMove(match,user.id,from as [number,number],to as [number,number]);
    }
    const { data: updated, error: updateError } = await admin.from('zuniqo_board_matches').update({...patch,version:match.version+1,updated_at:new Date().toISOString()})
      .eq('id',match.id).eq('version',match.version).eq('status','active').eq('current_turn_user_id',user.id).select().maybeSingle();
    if(updateError) throw updateError;
    if(!updated) return json({error:'The board changed before your move was saved. Refresh and try again.'},409);
    if(updated.status==='completed' && match.match_mode !== 'practice') {
      const {error:awardError}=await admin.rpc('zuniqo_award_board_match',{p_match_id:match.id});
      if(awardError) throw awardError;
    }
    return json({match:updated});
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected server error.' }, 400);
  }
});
