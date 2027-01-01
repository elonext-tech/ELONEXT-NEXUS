import json, os, unittest, job, registro

JOB = {"jobId": "77-1", "commit": "c" * 40, "versionName": "0.23.10-homologacao", "versionCode": 2310, "apkSha256": "a" * 64, "testIds": ["E17", "E24", "P03"]}
CERTO = {"schema": 1, "kind": "DANTE_QA_RESULT", "source": "POCO_PHYSICAL_QA", "jobId": "77-1", "commit": "c" * 40, "versionName": "0.23.10-homologacao", "versionCode": "2310", "physicalTestsObserved": True, "installedVerified": True, "roundStatus": "ROUND_FINISHED",
         "sourceApkSha256": "a" * 64, "signedApkSha256": "b" * 64, "installedApkSha256": "b" * 64,
         "startedUtc": "2027-01-02T10:00:00.1234567Z", "finishedUtc": "2027-01-02T10:20:00.1234567Z", "tests": [{"id": "E17", "status": "APROVADO", "reasonCode": "ASSERTION_PASSED_ON_DEVICE"}, {"id": "E24", "status": "APROVADO", "reasonCode": "ASSERTION_PASSED_ON_DEVICE"}]}
NO_AR = {"version": "2026-12-31.6 f8f0f0e", "at": 1798746508}


def fazer(r={}, agora=NO_AR, igual=True): return registro.registrar({**CERTO, **r}, JOB, agora, lambda a, b: igual)
def por(x, i): return next(t for t in x["testes"] if t["id"] == i)


class Registro(unittest.TestCase):
    def test_completo(self):
        x = fazer({"installedApkSha256": "b" * 64, "centralCommit": "f8f0f0e", "centralCommitEnd": "f8f0f0e"})
        self.assertEqual([x["central"]["commit"], x["central"]["origem"], x["aplicativo"]["apkInstaladoSha256"], x["valem"]], ["f8f0f0e", "executor", "b" * 64, 2])
        self.assertTrue(x["inicioUtc"].startswith("2027-01-02T10:00:00") and x["fimUtc"].startswith("2027-01-02T10:20:00")); self.assertEqual(por(x, "P03")["status"], "PENDENTE")

    def test_central_antiga_nao_homologa_o_que_depende_dela(self):
        x = fazer(igual=False); self.assertTrue(por(x, "E17")["vale"]); self.assertEqual([por(x, "E24")[k] for k in ("status", "vale", "naoValePor")], ["APROVADO", False, "CENTRAL_DIFERENTE"])

    def test_central_que_mudou_ou_calou_e_desconhecida(self):
        for r, a in (({}, None), ({}, {**NO_AR, "at": 1900000000}), ({}, {"version": "x", "at": 1}), ({"centralCommit": "f8f0f0e", "centralCommitEnd": "abcdef1"}, NO_AR), ({"centralCommit": "f8f0f0e", "centralCommitEnd": None}, NO_AR)):
            self.assertEqual(por(fazer(r, a), "E24")["naoValePor"], "CENTRAL_DESCONHECIDA")

    def test_apk_sem_prova_nao_vale(self):
        for r in ({"installedApkSha256": None}, {"installedApkSha256": "d" * 64}, {"signedApkSha256": None}, {"sourceApkSha256": "d" * 64}, {"sourceApkSha256": None}):
            x = fazer(r); self.assertEqual([x["valem"], por(x, "E17")["naoValePor"]], [0, "APK_NAO_COMPROVADO"])

    def test_rodada_interrompida_nao_vale(self): self.assertEqual(fazer({"roundStatus": "APK_INSTALL_FAILED", "physicalTestsObserved": False})["valem"], 0)

    def test_resultado_de_outro_candidato_para(self):
        t = CERTO["tests"]
        for r in ({"jobId": "78-1"}, {"commit": "d" * 40}, {"versionCode": "2309"}, {"kind": "X"}, {"source": "EMULADOR"}, {"tests": t + t[:1]}, {"tests": [{"id": "Z9", "status": "APROVADO"}]}, {"tests": [{"id": "E17", "status": "OK"}]}):
            with self.assertRaises(ValueError): fazer(r)

    def test_texto_livre_nao_entra(self): self.assertNotIn("segredo", json.dumps(fazer({"roundStatus": "segredo 1", "nota": "segredo", "installedApkSha256": "segredo", "tests": [{"id": "E17", "status": "REPROVADO", "reasonCode": "meu segredo", "x": "segredo"}]})))
    def test_ids_sem_central_existem(self): self.assertLessEqual(registro.SEM_CENTRAL, set(job.matriz()))


if __name__ == "__main__": unittest.main()
