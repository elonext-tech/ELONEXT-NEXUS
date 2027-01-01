import json, unittest, avisar

ENV = {"GITHUB_REPOSITORY": "a/b", "GITHUB_TOKEN": "g", "GITHUB_SHA": "c" * 40, "DANTE_ROTINA_ID": "trig_1", "DANTE_ROTINA_TOKEN": "t"}
def item(i, para, estado="ABERTA"): return {"id": i, "para": para, "estado": estado}


class Recado(unittest.TestCase):
    def setUp(self): self.idas = []
    def avisar(self, antes, agora, env=ENV): avisar.avisar(antes, agora, env, lambda url, *a: self.idas.append((url, *a)))

    def test_uma_sessao_para_varias_tarefas(self):
        self.avisar([], [item("1-1/A", "QA"), item("1-1/B", "DESENVOLVIMENTO"), item("1-1/C", "NOTEBOOK"), item("1-1/D", "PROPRIETARIO")])
        self.assertEqual(len(self.idas), 1); self.assertTrue(self.idas[0][0].endswith("/routines/trig_1/fire")); self.assertEqual(json.loads(self.idas[0][2]["text"])["ids"], ["1-1/A", "1-1/B"])

    def test_nada_novo_nao_acorda(self):
        a = item("1-1/A", "QA")
        for antes, agora in (([a], [a]), ([a], [item("1-1/A", "QA", "EM_CURSO")]), ([item("1-1/A", "QA", "EM_CURSO")], [item("1-1/A", "QA", "FEITA")]), ([a], [a, item("1-1/C", "NOTEBOOK")])): self.avisar(antes, agora)
        self.assertEqual(self.idas, [])

    def test_reaberta_acorda(self): self.avisar([item("1-1/A", "QA", "EM_CURSO")], [item("1-1/A", "QA")]); self.assertEqual(len(self.idas), 1)
    def test_pr(self): self.avisar([], [item("1-1/A", "PR58")]); self.assertEqual([x[0] for x in self.idas], ["https://api.github.com/repos/a/b/issues/58/comments"])
    def test_sem_segredo_falha_a_vista(self):
        with self.assertRaises(SystemExit): self.avisar([], [item("1-1/A", "QA")], {**ENV, "DANTE_ROTINA_TOKEN": ""})
        self.assertEqual(self.idas, [])


if __name__ == "__main__": unittest.main()
