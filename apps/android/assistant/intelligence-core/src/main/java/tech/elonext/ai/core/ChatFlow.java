package tech.elonext.ai.core;

import tech.elonext.ai.agent.ChatPeople;
import tech.elonext.ai.agent.ChatPeople.Person;
import tech.elonext.ai.agent.ChatSteps;
import tech.elonext.ai.agent.DeviceCommands;
import tech.elonext.ai.agent.DeviceCommands.Command;
import tech.elonext.ai.agent.DeviceCommands.Kind;
import tech.elonext.ai.language.Intents;
import tech.elonext.ai.util.Text;
import java.util.*;
import java.util.regex.Pattern;

/**
 * A WhatsApp conversation by voice, step by step: the app, whose conversation, the message, the yes. Only for the owner and
 * only with the contacts he authorized; without them every request keeps the way it had. Names, numbers and words stay in memory.
 */
final class ChatFlow {
    /** How long the next step may come without repeating what it is about. */
    private static final long STEP_MS = 120_000L;
    private static final Pattern STOP = Pattern.compile("^(?:cancela|cancelar|cancele|deixa(?: pra la| para la)?|esquece|pronto|parou|chega)(?: .{0,20})?$");
    private static final Pattern NONE = Pattern.compile("^(?:nao|nada|nenhum[a]?|ninguem)(?: .{0,20})?$");
    private static final Pattern BACK = Pattern.compile("^(?:volta|volte|voltar)(?: (?:atras|um passo|para tras))?$");
    private static final Pattern CHANGE = Pattern.compile("^(?:(?:quero |pode )?(?:troca|troque|trocar|muda|mude|mudar|edita|edite|editar|corrige|corrija|corrigir|refaz|refaca|altera|altere))(?: (?:a|essa|esta|o|esse))?(?: (?:mensagem|texto|recado))?$");

    private static final class State {
        final long until;
        /** The conversation open; null while only the app is. */
        final Person person; final String called, app;
        /** A request that waits for who it is to. {@code offered} empty: the name was not found. */
        Command waits; List<Person> offered; int tries; boolean remember;
        /** The message waits for its new words. */
        boolean rewrite;
        State(Person person, String called, String app, long until) { this.person = person; this.called = called; this.app = app; this.until = until; }
    }

    private final Intelligence ai;
    private volatile State state;
    ChatFlow(Intelligence ai) { this.ai = ai; }

    void drop() { state = null; }
    private State state() { State s = state; return s != null && ai.now() <= s.until ? s : null; }
    private State at(Person p, String called, String app) { return state = new State(p, called, app, ai.now() + STEP_MS); }

    /** WhatsApp was opened: whose conversation may come next. */
    void opened(String pkg) { if (people() != null) at(null, null, "com.whatsapp.w4b".equals(pkg) ? "whatsapp business" : "whatsapp"); }

    private List<Person> people() { DeviceCommands.Executor dx = ai.executor(); return dx == null ? null : dx.people(); }

    /** The conversation goes on without the name of the assistant. */
    boolean open() { return state() != null; }
    /** The core waits for a name or for the new words of the message. */
    boolean asks() { State s = state(); return s != null && (s.waits != null || s.rewrite); }

    /** Whether these words are a step of this conversation; anything else heard meanwhile is not for the assistant. */
    boolean takes(String heard) {
        State s = state();
        String t = String.join(" ", Text.words(heard));
        if (t.isEmpty()) return false;
        if (draft() != null && (BACK.matcher(t).matches() || CHANGE.matcher(t).matches())) return true;
        if (s == null) return false;
        if (STOP.matcher(t).matches()) return asks() || t.indexOf(' ') < 0;
        if (s.rewrite || s.waits != null && NONE.matcher(t).matches()) return true;
        if (s.waits != null) return s.offered.isEmpty() ? t.split(" ").length <= 4 : ChatPeople.pick(heard, s.offered) != null;
        return ChatSteps.parse(heard, true) != null;
    }

    private Command draft() { Command c = ai.waitingCommand(); return c != null && (c.kind == Kind.CHAT || c.kind == Kind.REPLY) ? c : null; }

    Response handle(Request req, long t0, String original) {
        DeviceCommands.Executor dx = ai.executor();
        if (dx == null) return null;
        String t = String.join(" ", Text.words(original));
        Command draft = draft();
        if (draft != null && CHANGE.matcher(t).matches()) {
            State s = state() != null ? state() : at(null, null, draft.arg("app"));
            s.waits = draft; s.offered = null; s.rewrite = true;
            ai.dropCommand();
            return ask(req, t0, "Qual é a nova mensagem?");
        }
        if (draft != null && BACK.matcher(t).matches()) {
            ai.dropCommand();
            State s = state();
            if (s != null) at(s.person, s.called, s.app);
            return ask(req, t0, "Descartei essa mensagem. O que eu escrevo?");
        }
        State s = state();
        if (s == null || draft != null) return null;
        if (s.rewrite || s.waits != null) {
            Command c = s.waits;
            if (STOP.matcher(t).matches() || BACK.matcher(t).matches() || !s.rewrite && NONE.matcher(t).matches()) { drop(); return say(req, t0, "Tudo bem, não fiz nada."); }
            if (s.rewrite) {
                String text = tech.elonext.ai.agent.MessageOrders.edited(original);
                at(s.person, s.called, s.app);
                c = c.with("text", Text.capitalize(text == null ? original.trim() : text));
                return ai.confirmLater(req, t0, c, "Ficou: \u201c" + c.arg("text") + "\u201d. Posso " + (c.kind == Kind.REPLY ? "enviar?" : "colocar na conversa?"));
            }
            Person one = ChatPeople.pick(original, s.offered);
            if (one != null) {
                if (s.remember) dx.nickname(c.arg("name"), one);
                Response r = to(req, t0, dx, c, one, ChatPeople.key(c.arg("name")).equals(ChatPeople.key(one.name)) ? one.name : c.arg("name"));
                return !s.remember || r.route == Response.Route.ERROR ? r : r.withText("Da próxima vez que você disser " + c.arg("name") + ", já sei que é " + one.name + ". " + r.text);
            }
            if (s.offered.isEmpty() && t.split(" ").length <= 4 && DeviceCommands.parse(t) == null) { drop(); return resolve(req, t0, dx, c.with("name", original.trim())); }
            if (!s.offered.isEmpty() && t.split(" ").length <= 4 && ++s.tries < 2 && DeviceCommands.parse(t) == null)
                return ask(req, t0, "Não peguei qual. É " + either(s.offered) + "?");
            drop();     // another subject
            return null;
        }
        if (STOP.matcher(t).matches()) { drop(); return say(req, t0, "Tudo bem."); }
        ChatSteps.Step step = ChatSteps.parse(original, true);
        return step == null ? null : step(req, t0, dx, step, s);
    }

    /** A whole request in one sentence, with WhatsApp in it. */
    Response whole(Request req, long t0, String original) {
        DeviceCommands.Executor dx = ai.executor();
        if (dx == null) return null;
        ChatSteps.Step step = ChatSteps.parse(original, false);
        if (step == null) return null;
        if (people() != null) return step(req, t0, dx, step, null);
        String text = step.text(step.who == null ? null : ChatPeople.family(step.who));     // without the contacts the owner picks the person in WhatsApp
        return step.app == null || step.who == null || text == null ? null : ai.deviceRequest(req, t0, dx, DeviceCommands.conversation(step.app, step.who, text));
    }

    private Response step(Request req, long t0, DeviceCommands.Executor dx, ChatSteps.Step step, State s) {
        String called = step.who != null ? step.who : s == null ? null : s.called;
        String app = step.app != null ? step.app : s == null ? "whatsapp" : s.app, text = step.text(called == null ? null : ChatPeople.family(called));
        Command c = DeviceCommands.conversation(app, called, text);
        if (step.who == null && s != null && s.person != null) return to(req, t0, dx, c, s.person, called);
        return resolve(req, t0, dx, c);
    }

    /** A message or a conversation the owner asked for in any other words. Null: it keeps the way it had. */
    Response request(Request req, long t0, DeviceCommands.Executor dx, Command c) {
        if (!req.owner() || c.arg("number") != null) return null;
        String said = Text.fold(req.text);
        boolean contact = c.kind == Kind.CONTACT && ("whatsapp".equals(c.arg("action")) || "sms".equals(c.arg("action")) && !said.matches(".*\\b(?:sms|torpedo)\\b.*"));
        if (!contact && (c.kind != Kind.CHAT || "telegram".equals(c.arg("app"))) || people() == null) return null;
        State s = state();
        Command m = DeviceCommands.conversation(said.matches(".*\\b(?:business|comercial)\\b.*") ? "whatsapp business" : "whatsapp", c.arg("name"), c.arg("text"));
        if (m.arg("name") == null && s != null && s.person != null) return to(req, t0, dx, m, s.person, s.called);
        return resolve(req, t0, dx, m);
    }

    private Response resolve(Request req, long t0, DeviceCommands.Executor dx, Command c) {
        List<Person> all = people();
        String who = c.arg("name");
        if (who == null) return hold(req, t0, c, Collections.<Person>emptyList(), false, "Para quem?");
        if (all == null) return ai.deviceRequest(req, t0, dx, DeviceCommands.contact(who, c.arg("text")));     // revoked meanwhile: the way of who never authorized
        List<Person> found = ChatPeople.find(who, all, dx.nicknames());
        if (found.isEmpty()) return hold(req, t0, c, found, false, "Não achei " + who + " nos seus contatos. Como está escrito na agenda?");
        if (found.size() == 1) return to(req, t0, dx, c, found.get(0), who);
        List<Person> some = found.size() > 4 ? found.subList(0, 4) : found;
        return hold(req, t0, c, some, true, "Encontrei " + (found.size() > 4 ? "vários" : String.valueOf(found.size())) + ". É " + either(some) + "?");
    }

    private Response hold(Request req, long t0, Command c, List<Person> offered, boolean remember, String question) {
        State s = at(null, null, c.arg("app"));
        s.waits = c; s.offered = new ArrayList<>(offered); s.remember = remember;
        return ask(req, t0, question);
    }

    private Response to(Request req, long t0, DeviceCommands.Executor dx, Command c, Person p, String called) {
        ai.privately();
        if (p.number == null) { drop(); return ai.reply(req, t0, Response.Route.REFUSE, "O número de " + p.name + " está incompleto na agenda. Confira o DDD.", Intents.DEVICE, 1, null, null); }
        at(p, called, c.arg("app"));
        Command full = c.with("name", p.name).with("number", p.number);
        if (c.arg("text") == null) return ai.runDevice(req, t0, dx, full);
        // An answer to a message that is still in the notifications goes by itself, by the way Android gives to it.
        String[] waiting = dx.unavailable(Kind.REPLY) == null && dx.missing(Kind.REPLY) == null ? dx.replyTarget(p.name, c.arg("app")) : null;
        if (waiting != null && ChatPeople.key(waiting[1]).equals(ChatPeople.key(p.name)))
            return ai.confirmLater(req, t0, DeviceCommands.reply(waiting[0], waiting[1], waiting[2], c.arg("text")), "Preparei a mensagem \u201c" + c.arg("text") + "\u201d para " + p.name + ". Posso enviar?");
        return ai.confirmLater(req, t0, full, "Preparei a mensagem \u201c" + c.arg("text") + "\u201d para " + p.name + ". Posso colocar na conversa?");
    }

    private static String either(List<Person> l) {
        List<String> n = ChatPeople.labels(l);
        return n.size() == 1 ? n.get(0) : String.join(", ", n.subList(0, n.size() - 1)) + " ou " + n.get(n.size() - 1);
    }
    private Response ask(Request req, long t0, String text) { ai.privately(); return ai.reply(req, t0, Response.Route.CLARIFY, text, Intents.DEVICE, 1, null, null); }
    private Response say(Request req, long t0, String text) { ai.privately(); return ai.reply(req, t0, Response.Route.RULE, text, Intents.CANCEL, 1, null, null); }
}
