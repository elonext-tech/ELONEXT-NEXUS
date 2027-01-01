package tech.elonext.ai.agent;

import tech.elonext.ai.util.Text;
import java.util.*;

/** Who the owner means, among the contacts the owner authorized. Nothing here is kept, logged or sent. */
public final class ChatPeople {
    private ChatPeople() {}

    public static final class Person {
        /** As written in the contact list; the number whole, with the country and only digits, or null when it cannot be completed. */
        public final String name, number;
        public final boolean favorite;
        public Person(String name, String number, boolean favorite) { this.name = name; this.number = number; this.favorite = favorite; }
    }

    private static final String[][] FAMILY = {{"pai", "papai", "painho", "paizinho"}, {"mae", "mamae", "mainha", "maezinha"}, {"vo", "vovo", "avo"},
        {"tio", "titio"}, {"tia", "titia"}, {"irmao"}, {"irma"}, {"filho"}, {"filha"}, {"amor"}, {"esposa"}, {"marido"}};

    /** "do meu pai" → "pai". */
    public static String key(String said) {
        return String.join(" ", Text.words(said)).replaceFirst("^(?:(?:para|pra|pro|com|de|da|do|a|o|ao) )*(?:(?:meu|minha) )?", "").trim();
    }

    /** What a relative is called at the start of a message ("Pai, …"); null for anybody else. */
    public static String family(String said) {
        String k = key(said);
        String[] w = said.trim().split(" ");
        for (String[] f : FAMILY) if (Arrays.asList(f).contains(k)) return Text.capitalize(w[w.length - 1]);
        return null;
    }

    /** One: that person. Several: the owner chooses. None: nobody like that. */
    public static List<Person> find(String said, List<Person> all, Map<String, Person> nicknames) {
        String want = key(said);
        if (want.isEmpty()) return Collections.emptyList();
        for (Map.Entry<String, Person> n : nicknames.entrySet()) if (key(n.getKey()).equals(want)) return Collections.singletonList(n.getValue());
        List<String> same = Collections.singletonList(want);
        for (String[] f : FAMILY) if (Arrays.asList(f).contains(want)) same = Arrays.asList(f);
        List<Person> exact = new ArrayList<>(), part = new ArrayList<>(), like = new ArrayList<>(), longer = new ArrayList<>();
        for (Person p : all) {
            String name = key(p.name);
            if (same.contains(name)) { exact.add(p); continue; }
            List<String> words = Arrays.asList(name.split(" "));
            if (words.containsAll(Arrays.asList(want.split(" ")))) part.add(p);
            else if (near(want, name) || near(want, words.get(0)) || want.contains(" ") && nearEach(want.split(" "), words) || words.stream().anyMatch(w -> sound(w).equals(sound(want)))) like.add(p);
            else if (want.length() >= 4 && sound(words.get(0)).startsWith(sound(want))) longer.add(p);     // "Polly" for Pollyana
        }
        for (List<Person> tier : Arrays.asList(exact, part, like, longer)) {
            List<Person> one = distinct(tier);
            if (one.size() > 1) {
                List<Person> dear = new ArrayList<>();
                for (Person p : one) if (p.favorite) dear.add(p);
                if (dear.size() == 1) return dear;
            }
            if (!one.isEmpty()) return one;
        }
        return Collections.emptyList();
    }

    /** Names written in more than one way: Polly, Poly, Poli. */
    private static String sound(String w) { return w.replace('y', 'i').replace("ph", "f").replaceAll("(.)\\1+", "$1"); }
    private static boolean near(String a, String b) { int max = a.length() >= 7 ? 2 : a.length() >= 4 ? 1 : 0; return max > 0 && a.charAt(0) == b.charAt(0) && Text.distance(a, b, max) <= max; }
    private static boolean nearEach(String[] want, List<String> words) {
        for (String w : want) { boolean found = false; for (String x : words) found |= w.equals(x) || !x.isEmpty() && near(w, x); if (!found) return false; }
        return true;
    }

    private static List<Person> distinct(List<Person> l) {
        Map<String, Person> by = new LinkedHashMap<>();
        for (Person p : l) by.putIfAbsent(p.number == null ? "?" + key(p.name) : p.number, p);
        return new ArrayList<>(by.values());
    }

    /** What tells each one apart when it is said aloud: the name or, when two have the same, the end of the number. */
    public static List<String> labels(List<Person> l) {
        List<String> out = new ArrayList<>();
        for (Person p : l) {
            int same = 0;
            for (Person q : l) if (key(q.name).equals(key(p.name))) same++;
            out.add(same > 1 && p.number != null ? p.name + ", final " + p.number.substring(p.number.length() - 4) : p.name);
        }
        return out;
    }

    private static final String[] ORDER = {"primeir", "segund", "terceir", "quart"};

    /** The one chosen among those just offered: by name, by the end of the number or by its place. Null when it is not clear. */
    public static Person pick(String said, List<Person> offered) {
        String t = key(said), digits = tech.elonext.ai.language.Entities.digits(t).replaceAll("\\D", "");
        if (t.split(" ").length <= 4) for (int i = 0; i < Math.min(ORDER.length, offered.size()); i++) if (t.matches("(?:e )?" + ORDER[i] + "[oa](?: del[ea]s)?")) return offered.get(i);
        if (digits.length() >= 3) {
            Person hit = null;
            for (Person p : offered) if (p.number != null && p.number.endsWith(digits)) { if (hit != null) return null; hit = p; }
            if (hit != null) return hit;
        }
        List<Person> l = find(said.replaceAll("(?i)\\bfinal\\b.*", ""), offered, Collections.<String, Person>emptyMap());
        return l.size() == 1 ? l.get(0) : null;
    }
}
