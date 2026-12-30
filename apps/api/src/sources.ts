/** Source Agent: licenças aceitas para guardar e reaproveitar, e quanto cada fonte pesa. */
const LICENSES: Array<[RegExp, { attribution: boolean }]> = [
  [/^CC0\b/i, { attribution: false }], [/^CC BY(?:-SA)? \d\.\d$/i, { attribution: true }], [/^(?:Domínio público|Public domain)$/i, { attribution: false }],
  [/^(?:Metadados abertos \(Crossref\)|Dados abertos governamentais|OGL.*|ODbL.*)$/i, { attribution: true }], [/^Autorizado pelo proprietário$/i, { attribution: false }],
];
export const licenseOk = (l: string): boolean => LICENSES.some(([re]) => re.test(l.trim()));
export const TRUST: Record<string, number> = { IBGE: 0.9, 'Banco Mundial': 0.9, Wikidata: 0.85, 'Wikipédia': 0.8, Crossref: 0.8, 'Wikimedia Commons': 0.8, 'Proprietário': 0.95 };
export const trust = (source: string): number => TRUST[source] ?? 0.6;
export const CONNECTORS = [
  { id: 'wikipedia', source: 'Wikipédia', entity: 'Wikimedia Foundation', license: 'CC BY-SA 4.0', attribution: 'título, link e licença em cada trecho', status: 'implemented' },
  { id: 'wikidata', source: 'Wikidata', entity: 'Wikimedia Foundation', license: 'CC0 1.0', attribution: 'não exigida; o link é mostrado', status: 'implemented' },
  { id: 'crossref', source: 'Crossref', entity: 'Crossref', license: 'Metadados abertos (Crossref)', attribution: 'DOI de cada trabalho; sem resumos nem textos', status: 'implemented' },
  { id: 'ibge', source: 'IBGE', entity: 'Instituto Brasileiro de Geografia e Estatística', license: 'Dados abertos governamentais', attribution: 'fonte e link em cada número', status: 'implemented' },
  { id: 'worldbank', source: 'Banco Mundial', entity: 'World Bank', license: 'CC BY 4.0', attribution: 'fonte e link em cada número', status: 'implemented' },
  { id: 'agenciabrasil', source: 'Agência Brasil', entity: 'EBC', license: 'Título e link, com citação da fonte', attribution: 'só título, data e link; a matéria fica no site dela', status: 'implemented' },
  { id: 'metno', source: 'MET Norway', entity: 'Instituto Meteorológico da Noruega', license: 'CC BY 4.0', attribution: 'fonte e hora da previsão na resposta', status: 'implemented' },
  { id: 'owner', source: 'Proprietário', entity: 'ELONEXT', license: 'Autorizado pelo proprietário', attribution: 'conforme cada documento', status: 'implemented' },
  { id: 'commons', source: 'Wikimedia Commons', entity: 'Wikimedia Foundation', license: 'por arquivo', attribution: 'autor, link e licença em cada imagem', status: 'implemented' },
  { id: 'openalex', source: 'OpenAlex', entity: 'OurResearch', license: 'CC0 1.0', attribution: 'não exigida', status: 'pending' },
];
