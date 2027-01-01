package tech.elonext.ai.design;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Information architecture of the interface: three tabs (Início, Conversa, Ajustes); the daily tools are in Recursos,
 * inside Ajustes, and every other screen is one or two levels below a row of Ajustes. Every screen of the older
 * versions is still here (the tests check it), so the redesign moves things and removes none.
 */
public final class Navigation {
    private Navigation() {}

    public static final String HOME = "Início", CHAT = "Conversa", MODULES = "Recursos", SETTINGS = "Ajustes",
        SETUP = "Configuração", VOICE = "Modo de voz", TASKS = "Notas e tarefas", APPS = "Aplicativos", AGENDA = "Agenda",
        MUSIC = "Música", NEXUS = "NEXUS", STORAGE = "Armazenamento", ABOUT = "Sobre", MEMORY = "Memórias", GHOST = "GHOST ONE";
    /** The rows of Ajustes, with {@link #MODULES} and {@link #NEXUS}; {@link #COMMANDS} and {@link #MIND} are inside Recursos. */
    public static final String SPEECH = "Voz e segundo plano", COMMANDS = "Rotinas e comandos", MIND = "Documentos e pesquisa",
        PRIVACY = "Privacidade e permissões", DEVICE = "Dispositivos e atualizações", HELP = "Ajuda";
    /** The three tabs, always in this order. */
    public static final List<String> TABS = Collections.unmodifiableList(Arrays.asList(HOME, CHAT, SETTINGS));

    public static final String WAKE_NAMES = "Nomes que me chamam";

    /** The eleven screens of 0.4.0. */
    public static final String[] LEGACY_SCREENS = {"Conversa", "Voz", "Memórias", "Biblioteca", "Modelos", "Lembretes", "Aprendizado", "Integrações", "Ferramentas", "Diagnóstico", "Ajustes"};

    /** One row: the screen it opens, what it is for, and whether the optional lock covers it. */
    public static final class Item {
        public final String screen, title, detail; public final boolean sensitive;
        Item(String screen, String title, String detail, boolean sensitive) { this.screen = screen; this.title = title; this.detail = detail; this.sensitive = sensitive; }
    }

    /** Rows under one label. The parent is the tab or the hub that shows them. */
    public static final class Section {
        public final String parent, name; public final List<Item> items;
        Section(String parent, String name, Item... items) { this.parent = parent; this.name = name; this.items = Collections.unmodifiableList(Arrays.asList(items)); }
    }

    private static Item item(String screen, String title, String detail) { return new Item(screen, title, detail, false); }
    private static Item locked(String screen, String title, String detail) { return new Item(screen, title, detail, true); }

    /** Ajustes in two groups; each row is a hub of its own but NEXUS, which is one screen. */
    public static final List<Section> SECTIONS = Collections.unmodifiableList(Arrays.asList(
        new Section(SETTINGS, "Seu assistente",
            item(SPEECH, SPEECH, "TITAN, microfone e GHOST ONE"),
            item(MODULES, MODULES, "Agenda, tarefas, memória e rotinas"),
            item(NEXUS, "Conta e NEXUS", "Conta e dispositivos")),
        new Section(SETTINGS, "Controle",
            item(PRIVACY, PRIVACY, "Acessos, bloqueio e seus dados"),
            item(DEVICE, DEVICE, "Versões, espaço, cópias e aparência"),
            item(HELP, HELP, "Dúvidas, testes e informações")),
        new Section(MODULES, "",
            item(AGENDA, "Agenda e lembretes", "Compromissos e avisos"),
            item(TASKS, "Notas e listas", "Tarefas e anotações"),
            locked(MEMORY, "Memória", "O que você pediu para guardar"),
            item(COMMANDS, COMMANDS, "O que faço, rotinas e casa"),
            item(MUSIC, "Música", "Tocar, pausar e trocar"),
            item(APPS, "Aplicativos e mensagens", "Abrir pelo nome"),
            item("Imagens", "Visão", "Imagens, vídeos e tela"),
            item(MIND, MIND, "Seus arquivos, pesquisa e aprendizado")),
        new Section(SPEECH, "",
            item(WAKE_NAMES, "Nome de chamada", "Quais ouço e gravação do seu"),
            item("Voz", "Voz e fala", "Ouvir, responder e pronúncia"),
            item(GHOST, "GHOST ONE", "Cápsula e expressões")),
        new Section(SPEECH, "Mais opções",
            item("Personalidade", "Personalidade", "Nome, tom e tamanho das respostas"),
            locked("Minha voz", "Minha voz", "Para eu reconhecer quem fala"),
            item("Assistente do Android", "Assistente do Android", "Chamar o ELONEXT pelo próprio celular")),
        new Section(COMMANDS, "",
            item("Ferramentas", "Comandos", "O que posso fazer neste celular"),
            item("Habilidades", "Comandos ensinados", "Testar, mudar e levar para outro celular"),
            item("Rotinas", "Rotinas e projetos", "Sequências que você ensinou"),
            locked("Casa inteligente", "Casa inteligente", "Luzes, tomadas e cenas"),
            item("Execuções", "Histórico", "O que foi feito e quando")),
        new Section(MIND, "",
            item("Biblioteca", "Meus documentos", "Importar, pesquisar e comparar"),
            item("Pesquisa online", "Pesquisa e clima", "Só quando você autorizar"),
            locked("Aprendizado", "Aprendizado", "O que aprendi com você")),
        new Section(PRIVACY, "",
            item("Permissões", "Permissões", "O que o Android deixa eu usar"),
            item("Privacidade", "Microfone e dados", "Desligar sensores e apagar dados"),
            locked("Proteção", "Bloqueio", "Biometria ou senha do celular"),
            locked("Meu rosto", "Meu rosto", "Cadastro opcional para eu reconhecer você"),
            locked("Integrações", "Aplicativos conectados", "WhatsApp pela voz e quem pode usar o ELONEXT")),
        new Section(DEVICE, "",
            item("Atualizações", "Atualizações", "Versões novas do ELONEXT"),
            item(STORAGE, "Armazenamento", "Espaço usado e limpeza"),
            locked("Cópias", "Cópias de segurança", "Exportar, importar e restaurar"),
            item("Aparência", "Aparência", "Tema e animações"),
            item("Desempenho", "Desempenho", "Economia, jogos e perfis")),
        new Section(HELP, "",
            item("Testar neste celular", "Testar neste celular", "Três minutos, falando comigo"),
            item("Diagnóstico", "Diagnóstico", "Como estou e o que fazer"),
            item(SETUP, "Refazer a configuração", "Nomes, voz e permissões"),
            item("Agentes", "Divisão do trabalho", "Qual parte cuidou de cada pedido"),
            item(ABOUT, "Sobre o ELONEXT", "Versão e licenças"))));

    /** The screen a name opens: known screens as they are, names of older versions where they live now, the rest at home. */
    public static String resolve(String screen) {
        if (screen == null) return HOME;
        if (TABS.contains(screen) || VOICE.equals(screen)) return screen;
        switch (screen) {
            case "Central de controle": case "Módulos": case "Capacidades": return MODULES;   // the names of this screen until 0.22
            case "Sistema": case "Configurações": return SETTINGS;
            case "Lembretes": case "Notas": return TASKS;
            case "Memória": return MEMORY;
            case "Modelos": case "Pacotes": return STORAGE;   // screens until 0.20
            case "Conhecimento": case "Inteligência e memória": return MIND;   // hubs until 0.22
            case "Automações": case "Comandos e automações": return COMMANDS;
            case "Assistente": case "Voz e personalidade": return SPEECH;
            case "Identidade": case "Privacidade e dados": return PRIVACY;
            case "Avançado": return DEVICE;
            default: return find(screen) == null ? HOME : screen;
        }
    }

    public static Item find(String screen) {
        for (Section s : SECTIONS) for (Item i : s.items) if (i.screen.equals(screen)) return i;
        return null;
    }

    /** Sections shown by a tab or a hub, in order; empty for a plain screen. */
    public static List<Section> of(String parent) {
        List<Section> out = new ArrayList<>();
        for (Section s : SECTIONS) if (s.parent.equals(parent)) out.add(s);
        return out;
    }

    public static boolean isHub(String screen) { return !TABS.contains(screen) && !of(screen).isEmpty(); }

    /** Where "back" goes when the screen was opened from outside: up one level, a tab to the home, the home out of the app (null). */
    public static String backFrom(String screen) {
        if (HOME.equals(screen)) return null;
        if (TABS.contains(screen)) return HOME;
        if (VOICE.equals(screen)) return CHAT;
        for (Section s : SECTIONS) for (Item i : s.items) if (i.screen.equals(screen)) return s.parent;
        return HOME;
    }

    /** The tab a screen belongs to. */
    public static String tabOf(String screen) {
        String s = screen;
        for (int i = 0; i < 5 && s != null; i++) { if (TABS.contains(s)) return s; s = backFrom(s); }
        return HOME;
    }

    public static List<String> screens() {
        Set<String> out = new LinkedHashSet<>(TABS);
        out.add(VOICE);
        for (Section s : SECTIONS) for (Item i : s.items) out.add(i.screen);
        return new ArrayList<>(out);
    }
}
