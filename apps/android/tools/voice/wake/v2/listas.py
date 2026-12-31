import re,collections,unicodedata
# nomes que passam a vir prontos; os 4 primeiros já vinham
PRONTOS=["Elonext","Jarvis","Assistente","IT","Nexus","Titan","Bruno","Luna","Sofia","Max","Thor","Pedro","Ana","Maria","João","Lucas","Gabriel","Miguel","Alice","Laura","Júlia","Davi","Arthur","Rafael","Atlas","Aurora","Jade","Nina","Zeca","Sexta-feira","Computador","Meu amigo"]
# nunca treinam nada: medem o nome gravado pela pessoa
TESTE=["Tobias","Pandora","Beatriz","Alfredo","Estrela","Fernando","Gaia","Otávio","Kiara","Marvin","Seu Zé","Cristal"]
NOMES="""Adriana Alana Alberto Alessandra Alexandre Aline Amanda Amélia André Andréa Ângela Antônio Augusto Bárbara Benício Bernardo Bianca Breno Bruna Caio Camila Carla Carlos Carolina Cauã Cecília Célia César Clara Cláudia Cláudio Cristiano Daniel Daniela Danilo Débora Denise Diego Diogo Douglas Edson Eduardo Eduarda Elaine Eliane Elias Elisa Eloá Emanuel Emília Enzo Érica Ester Eva Fábio Fabiana Felipe Fernanda Flávia Francisco Gael Geraldo Giovana Guilherme Gustavo Heitor Helena Heloísa Henrique Hugo Iara Igor Inês Ingrid Isabela Isaque Ivan Jaqueline Joaquim Jonas Jorge José Joana Juliana Júlio Karen Larissa Leandro Leonardo Letícia Lívia Lorena Lúcia Luciana Luísa Luiz Manuela Marcela Marcelo Márcia Marcos Mariana Marina Mário Marta Mateus Melissa Milena Mônica Murilo Natália Nicolas Noah Olívia Osvaldo Patrícia Paula Paulo Priscila Raquel Rebeca Renata Renato Ricardo Rita Roberto Rodrigo Rogério Rosa Samuel Sandra Sara Sérgio Silvia Simone Sônia Tainá Tatiana Teresa Thiago Tomás Valentina Valéria Vanessa Vera Vicente Vinícius Vitor Vitória Wagner Wesley Yasmin Yuri Zé Apolo Athena Zeus Orion Nova Íris Eco Pixel Neo Trinity Robô Fantasma Mestre Chefe Amigão Parceiro Capitão Doutor Professor Galáxia Cometa Vulcão Trovão Raio Relâmpago Sombra Tigre Falcão Lobo Dragão Fênix Ártemis Ares Hermes Odin Loki Freya Merlin Sancho Zorro Batman Alfred Friday Cortana Alexa Siri Bixby Google""".split()
def limpa(w): return unicodedata.normalize('NFD',w.lower()).encode('ascii','ignore').decode()
def palavras(n):
    c=collections.Counter()
    for l in open('fl.tsv',encoding='utf8'):
        p=l.split('\t')
        if len(p)>3: c.update(re.findall(r'[a-zà-ü]{4,12}',p[3].lower()))
    fora={limpa(x) for x in TESTE};b=[];v=set()
    for w in NOMES+PRONTOS+[w for w,_ in c.most_common(3000)]:
        k=limpa(w)
        if k in fora or k in v or w in('IT',): continue
        v.add(k);b.append(w)
        if len(b)>=n:break
    return b
CMD="que horas são?|abre o zap.|liga a lanterna.|aumenta o volume.|toca uma música.|como vai o tempo hoje?|que dia é hoje?|abre a câmera.|me lembra de beber água.|manda mensagem pra minha mãe.|quem descobriu o Brasil?|desliga o wifi.|coloca um alarme pras sete.|tá me ouvindo?|cê pode me ajudar?|abre o free fire.|pesquisa uma receita de bolo.|liga pro meu pai.|o que tem na minha agenda?|bom dia.".split('|')
