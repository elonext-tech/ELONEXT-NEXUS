package tech.elonext.ai.context;

import tech.elonext.ai.util.Text;
import java.util.*;
import java.util.regex.*;

/** "nesta conversa o código é RUBI": holds while this conversation lasts, only in RAM, and is asked back by its name. Nothing goes to memory or to the central. */
public final class HereFacts {
    private static final Pattern TELL = Pattern.compile("^(?:agora |entao )?(?:(?:n[eo]ssa|nesta|para esta|so nesta) conversa,? (?:o |a )?(.{2,40}?)|(?:o |a )?(.{2,40}?) (?:nesta|nessa|desta|dessa) conversa) (?:e|eh|sera|passa a ser|vai ser) ([^.;!?]{1,60})[ .;!]*(?:(?:responda|diga) .{1,30})?$");
    private static final Pattern ASK = Pattern.compile("^(?:e )?(?:qual|quem) (?:e|era|ficou sendo)(?: mesmo)? (?:o |a )?(.{2,40}?)(?: (desta|dessa|nesta|nessa) conversa| atual| agora)?[ ?!.]*$");
    private final Map<String, String> told = Collections.synchronizedMap(new LinkedHashMap<String, String>());

    /** The fact kept, {name, value} as written, or null when this is not one. */
    public String[] tell(String said) {
        Matcher m = TELL.matcher(Text.foldSameLength(said));
        if (!m.matches()) return null;
        int g = m.start(1) < 0 ? 2 : 1;
        String value = said.substring(m.start(3), m.end(3)).trim(), name = m.group(g).trim();
        if (told.size() >= 20 && !told.containsKey(name)) told.clear();
        told.put(name, value);
        return new String[] {said.substring(m.start(g), m.end(g)).trim(), value};
    }

    /** What was told under that name; part of the name is enough only when the question points to this conversation. */
    public String ask(String said) {
        Matcher m = ASK.matcher(Text.foldSameLength(said));
        if (!m.matches()) return null;
        String exact = told.get(m.group(1).trim()), one = null;
        if (exact != null || m.group(2) == null) return exact;
        synchronized (told) { for (Map.Entry<String, String> e : told.entrySet()) if (e.getKey().startsWith(m.group(1).trim() + " ")) { if (one != null) return null; one = e.getValue(); } }
        return one;
    }

    public void clear() { told.clear(); }
}
