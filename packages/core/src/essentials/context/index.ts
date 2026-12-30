/** Provider-bound context only. Uses the existing privacy redactor, no database, embedding,
 * summarization request, cache, memory expansion or new API. Preserve the current 12/6 budgets. */
import { redact } from '../../privacy.ts';
import { clip } from '../../text.ts';
export interface HistoryTurn { role:'user'|'assistant'; text:string }
const MAX_TURNS=12, RECENT=6, RECENT_CHARS=1200, OLDER_CHARS=240;
export const CONTEXT_MAX_CHARS=RECENT*RECENT_CHARS+(MAX_TURNS-RECENT)*OLDER_CHARS;
/** Drop orphan/incomplete turns instead of inventing a missing message. Trusted caller provides
 * chronological history of this one authenticated user's conversation; do not share across UIDs.
 * Input is the existing schema-validated history; defensively bound work to the newest 24 entries. */
export function compactHistory(history:readonly HistoryTurn[]|undefined):HistoryTurn[]{
  const pairs:HistoryTurn[][]=[];let pending:HistoryTurn|undefined;
  for(const h of (history??[]).slice(-24)){
    if(!h||typeof h.text!=='string'||h.text.length>4000||!h.text.trim()){pending=undefined;continue;}
    if(h.role==='user'){pending=h;continue;}
    if(h.role==='assistant'&&pending){pairs.push([pending,h]);pending=undefined;}
    else pending=undefined;
  }
  const turns=pairs.slice(-MAX_TURNS/2).flat();
  return turns.map((h,i)=>({role:h.role,text:clip(redact(h.text),i>=turns.length-RECENT?RECENT_CHARS:OLDER_CHARS)}));
}
