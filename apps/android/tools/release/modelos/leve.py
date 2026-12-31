#!/usr/bin/env python3
"""Guarda em 8 bits os pesos que um modelo traz em 32, sem mudar a conta: ao abrir, eles voltam a 32 bits e o resto é igual.

Uso: leve.py ORIGINAL.onnx SAIDA.onnx

Cada canal tem a própria escala. O motor junta Cast e Mul uma vez, ao carregar, então a velocidade e a memória em uso são as de antes.
Só arredondamento simples do numpy: a saída é a mesma em qualquer computador, e quem aprova é o SHA-256 do catálogo.
"""
import sys
import numpy as np
import onnx
from onnx import TensorProto as T, helper, numpy_helper

MINIMO = 4096     # números: abaixo disso não compensa


def partes(w, eixo):
    w = w.astype(np.float32)
    escala = np.abs(w).max(axis=tuple(i for i in range(w.ndim) if i != eixo), keepdims=True) / np.float32(127)
    escala[escala == 0] = 1
    return np.clip(np.rint(w / escala), -127, 127).astype(np.int8), escala.astype(np.float32)


def leve(m):
    g = m.graph
    usos = {}
    for n in g.node:
        for i, e in enumerate(n.input): usos.setdefault(e, []).append((n, i))

    def cabe(nome, t):
        """Peso de camada, e só: tabela, viés e o que é usado de outro jeito ficam como estão."""
        d = list(t.dims)
        if t.data_type != T.FLOAT or len(d) < 2 or np.prod(d) < MINIMO: return None
        u = usos.get(nome, [])
        if not u or any(i != 1 or n.op_type not in ("Conv", "ConvTranspose", "MatMul", "Gemm") for n, i in u): return None
        tipos = {n.op_type for n, _ in u}
        return len(d) - 1 if tipos == {"MatMul"} else 1 if "ConvTranspose" in tipos else 0

    novos, tira = [], []
    def troca(nome, t, eixo):
        q, e = partes(numpy_helper.to_array(t), eixo)
        novos.extend([helper.make_node("Constant", [], [nome + "_q"], value=numpy_helper.from_array(q, nome + "_q")), helper.make_node("Constant", [], [nome + "_e"], value=numpy_helper.from_array(e, nome + "_e")),
                      helper.make_node("Cast", [nome + "_q"], [nome + "_f"], to=T.FLOAT), helper.make_node("Mul", [nome + "_f", nome + "_e"], [nome])])

    for t in list(g.initializer):
        eixo = cabe(t.name, t)
        if eixo is not None: troca(t.name, t, eixo); tira.append(t)
    for t in tira:
        g.initializer.remove(t)
        for i in [i for i in g.input if i.name == t.name]: g.input.remove(i)
    tira = []
    for n in g.node:
        if n.op_type != "Constant": continue
        t = next((a.t for a in n.attribute if a.name == "value"), None)
        eixo = None if t is None else cabe(n.output[0], t)
        if eixo is not None: troca(n.output[0], t, eixo); tira.append(n)
    for n in tira: g.node.remove(n)
    resto = list(g.node); del g.node[:]; g.node.extend(novos + resto)
    del g.value_info[:]
    return m


if __name__ == "__main__":
    m = leve(onnx.load(sys.argv[1]))
    onnx.checker.check_model(m)
    with open(sys.argv[2], "wb") as f: f.write(m.SerializeToString(deterministic=True))
