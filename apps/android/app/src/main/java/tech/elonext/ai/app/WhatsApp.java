package tech.elonext.ai.app;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import android.widget.EditText;
import android.widget.LinearLayout;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import tech.elonext.ai.agent.ChatPeople;
import tech.elonext.ai.agent.ChatPeople.Person;
import java.util.*;

/**
 * WhatsApp by voice, off until the owner turns it on. The contacts are read from Android at each request and only the nicknames the
 * owner chose stay, in this phone. It opens conversations by the public wa.me address: no account, no session, no message is read.
 */
final class WhatsApp {
    private WhatsApp() {}
    static final String PERSONAL = "com.whatsapp", BUSINESS = "com.whatsapp.w4b";
    private static final String ON = "whatsapp_people", APP = "whatsapp_app", NICKNAMES = "whatsapp_nicknames";

    static boolean permitted(Context c) { return c.checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED; }
    static boolean on(Context c) { return prefs(c).getBoolean(ON, false) && permitted(c); }
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("elonext", Context.MODE_PRIVATE); }
    private static boolean installed(Context c, String pkg) { return c.getPackageManager().getLaunchIntentForPackage(pkg) != null; }

    /** The app of this request: the one that was named, the owner's choice, or the one there is. */
    static String app(Context c, String said) {
        String want = said != null && said.contains("business") ? BUSINESS : prefs(c).getString(APP, PERSONAL);
        return installed(c, want) ? want : BUSINESS.equals(want) ? PERSONAL : BUSINESS;
    }

    static Uri conversation(String number, String text) { return Uri.parse("https://wa.me/" + number + (text == null || text.isEmpty() ? "" : "?text=" + Uri.encode(text))); }

    /** The number as wa.me takes it: with the country, only digits. Null when something is missing, like the area code. */
    static String whole(Context c, String number) {
        if (number == null) return null;
        android.telephony.TelephonyManager phone = c.getSystemService(android.telephony.TelephonyManager.class);   // null on a tablet
        String country = phone == null ? null : phone.getSimCountryIso();
        String full = android.telephony.PhoneNumberUtils.formatNumberToE164(number, country == null || country.isEmpty() ? "BR" : country.toUpperCase(Locale.ROOT));
        return full == null || full.startsWith("+55") && full.length() < 13 ? null : full.substring(1);     // Android lets "90000-0003" pass as a whole number of Brazil
    }

    /** One number for each contact: the main one, the mobile, or the first that is whole. Null when the owner did not authorize it. */
    static List<Person> people(Context c) {
        if (!on(c)) return null;
        Map<Long, Person> by = new LinkedHashMap<>();
        try (Cursor r = c.getContentResolver().query(Phone.CONTENT_URI, new String[] {Phone.CONTACT_ID, Phone.DISPLAY_NAME, Phone.NUMBER, Phone.STARRED}, null, null,
                Phone.IS_SUPER_PRIMARY + " DESC, " + Phone.TYPE + "=" + Phone.TYPE_MOBILE + " DESC, " + Phone._ID)) {
            while (r != null && r.moveToNext()) {
                Person had = by.get(r.getLong(0));
                if (had != null && had.number != null || r.getString(1) == null) continue;
                by.put(r.getLong(0), new Person(r.getString(1).trim(), whole(c, r.getString(2)), r.getInt(3) != 0));
            }
        } catch (SecurityException e) { return null; }     // taken back in this very moment
        return new ArrayList<>(by.values());
    }

    static Map<String, Person> nicknames(Context c) {
        Map<String, Person> out = new LinkedHashMap<>();
        try {
            JSONObject all = new JSONObject(prefs(c).getString(NICKNAMES, "{}"));
            for (Iterator<String> i = all.keys(); i.hasNext();) { String k = i.next(); JSONArray p = all.getJSONArray(k); out.put(k, new Person(p.getString(0), p.getString(1), true)); }
        } catch (JSONException e) { prefs(c).edit().remove(NICKNAMES).apply(); }
        return out;
    }

    /** {@code who} null forgets it. */
    static void nickname(Context c, String said, Person who) {
        Map<String, Person> all = nicknames(c);
        all.keySet().removeIf(k -> ChatPeople.key(k).equals(ChatPeople.key(said)));
        if (who != null && who.number != null) all.put(said.trim(), who);
        JSONObject o = new JSONObject();
        try { for (Map.Entry<String, Person> e : all.entrySet()) o.put(e.getKey(), new JSONArray().put(e.getValue().name).put(e.getValue().number)); }
        catch (JSONException e) { return; }
        prefs(c).edit().putString(NICKNAMES, o.toString()).apply();
    }

    static void forget(Context c) {
        prefs(c).edit().remove(ON).remove(APP).remove(NICKNAMES).apply();
        if (Build.VERSION.SDK_INT >= 33 && permitted(c)) c.revokeSelfPermissionOnKill(Manifest.permission.READ_CONTACTS);
    }

    // ---------------------------------------------------------------- the screen, inside Integrações

    static void section(MainActivity a, LinearLayout col, Runnable refresh) {
        Core core = Core.get(a);
        col.addView(Ui.section(a, "WhatsApp"));
        boolean personal = installed(a, PERSONAL), business = installed(a, BUSINESS);
        if (!personal && !business) { Ui.add(col, Ui.muted(a, "O WhatsApp não está instalado neste celular.")); return; }
        col.addView(Ui.switchRow(a, R.drawable.ic_chat, "Abrir a conversa certa",
            yes -> !yes ? "Desligado. Você escolhe a pessoa na lista a cada pedido." : "Procuro o nome na sua agenda. Os contatos não saem deste celular.", on(a), yes -> {
                core.prefs.edit().putBoolean(ON, yes).apply();
                if (yes && !permitted(a)) PermissionCenter.ask(a, core, Manifest.permission.READ_CONTACTS);
                else refresh.run();
            }));
        if (!on(a)) {
            if (core.prefs.getBoolean(ON, false)) Ui.add(col, Ui.muted(a, "Falta liberar os contatos no Android. Depois de liberar, volte a esta tela."));
            Ui.add(col, Ui.muted(a, "É opcional. Não peço senha, código nem QR do WhatsApp, e não leio suas conversas."));
            return;
        }
        if (personal && business) Ui.add(col, Ui.segmented(a, new String[] {"Pessoal", "Business"}, BUSINESS.equals(app(a, null)) ? "Business" : "Pessoal",
            s -> { core.prefs.edit().putString(APP, "Business".equals(s) ? BUSINESS : PERSONAL).apply(); refresh.run(); }));
        for (Map.Entry<String, Person> n : nicknames(a).entrySet())
            col.addView(Ui.listRow(a, R.drawable.ic_chat, n.getKey(), n.getValue().name, Ui.muted(a, "Apagar"),
                v -> Ui.confirm(a, "Apagar apelido", "\"" + n.getKey() + "\" deixa de indicar " + n.getValue().name + ".", "Apagar", () -> { nickname(a, n.getKey(), null); refresh.run(); })));
        Ui.add(col, Ui.actions(a, Ui.button(a, "Adicionar favorito", false, v -> add(a, refresh)), Ui.danger(a, "Desligar e apagar",
            v -> Ui.confirm(a, "Desligar o WhatsApp", "Apaga os apelidos e deixo de ler os contatos. Suas conversas não mudam.", "Desligar", () -> { forget(a); refresh.run(); }))));
        Ui.add(col, Ui.muted(a, "Eu deixo a mensagem escrita na conversa. O toque em enviar é seu: o WhatsApp não permite que outro aplicativo envie."));
    }

    private static void add(MainActivity a, Runnable refresh) {
        LinearLayout box = Ui.column(a);
        EditText nick = Ui.input(a, "Como você chama. Ex.: meu pai", false), name = Ui.input(a, "Nome na agenda", false);
        Ui.add(box, nick); Ui.add(box, name);
        android.app.Dialog[] d = new android.app.Dialog[1];
        Ui.add(box, Ui.actions(a, Ui.button(a, "Salvar", true, v -> {
            List<Person> all = people(a), found = all == null || nick.getText().toString().trim().isEmpty() ? Collections.<Person>emptyList() : ChatPeople.find(name.getText().toString(), all, Collections.<String, Person>emptyMap());
            if (found.isEmpty()) { a.toast("Não achei esse nome na agenda."); return; }
            if (found.size() == 1) { save(a, nick, found.get(0), d[0], refresh); return; }
            String[] labels = ChatPeople.labels(found).toArray(new String[0]);
            Ui.dialog(a).setTitle("Qual deles?").setItems(labels, (x, i) -> save(a, nick, found.get(i), d[0], refresh)).show();
        })));
        d[0] = Ui.sheet(a, "Favorito", box);
    }

    private static void save(MainActivity a, EditText nick, Person p, android.app.Dialog d, Runnable refresh) {
        if (p.number == null) { a.toast("O número de " + p.name + " está sem DDD na agenda."); return; }
        nickname(a, nick.getText().toString(), p);
        d.dismiss(); refresh.run();
    }
}
