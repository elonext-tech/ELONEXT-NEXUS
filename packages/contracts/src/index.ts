/**
 * Contrato v1. É a única definição: gera o openapi.json publicado e valida as entradas da API em execução.
 * Regra de evolução: só acrescentar campos opcionais. Renomear ou retirar exige /v2.
 */
export interface Schema {
  type?: 'object' | 'array' | 'string' | 'integer' | 'number' | 'boolean'; description?: string; properties?: Record<string, Schema>; required?: string[]; additionalProperties?: boolean | Schema;
  items?: Schema; enum?: readonly (string | number)[]; minLength?: number; maxLength?: number; pattern?: string; minimum?: number; maximum?: number; maxItems?: number; $ref?: string; format?: string;
}
const str = (maxLength: number, o: Schema = {}): Schema => ({ type: 'string', maxLength, ...o });
const int = (o: Schema = {}): Schema => ({ type: 'integer', ...o });
const num: Schema = { type: 'number' };
const bool: Schema = { type: 'boolean' };
const list = (items: Schema, maxItems: number): Schema => ({ type: 'array', items, maxItems });
const ref = (n: string): Schema => ({ $ref: `#/components/schemas/${n}` });
const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({ type: 'object', properties, required, additionalProperties: false, ...(description ? { description } : {}) });
const open = (s: Schema): Schema => ({ ...s, additionalProperties: true });   // respostas: o cliente ignora campo novo

export const COLLECTIONS = ['preference', 'note', 'task', 'event', 'conversation'] as const;
const STYLES = ['equilibrado', 'cordial', 'bem_humorado', 'direto', 'didatico', 'tecnico', 'calmo', 'motivador', 'casual', 'formal'] as const;
export const schemas: Record<string, Schema> = {
  AskRequest: obj({
    question: str(4000, { minLength: 1 }), language: str(5, { enum: ['pt', 'en', 'es'] }), client_id: str(64, { pattern: '^[\\w-]*$' }),
    history: list(obj({ role: str(9, { enum: ['user', 'assistant'] }), text: str(4000) }, ['role', 'text']), 12),
    attachments: list(obj({ type: str(5, { enum: ['text', 'image'] }), name: str(200), mime: str(60), data: str(1_400_000, { description: 'Texto puro, ou base64 da imagem (até ~1 MB). Nunca é guardado.' }) }, ['type', 'data']), 4),
    mode: str(12, { enum: ['auto', 'stored_only'], description: 'stored_only: só conhecimento já guardado, sem pesquisa externa nem modelo.' }),
    share: { type: 'boolean', description: 'Autoriza reaproveitar esta pergunta, sem dado pessoal, no conhecimento coletivo. Padrão: falso.' },
  }, ['question']),
  Citation: open(obj({ n: int(), title: str(500), excerpt: str(4000), url: str(2000), source: str(200), license: str(100), author: str(300), date: str(30) }, ['n', 'title', 'excerpt', 'url', 'source', 'license'])),
  Command: open(obj({ name: str(40), args: { type: 'object', additionalProperties: true }, confirm: bool }, ['name', 'args', 'confirm'])),
  AskResponse: open(obj({
    id: str(64), kind: str(20, { enum: ['answer', 'command', 'unavailable'] }), text: str(20_000), language: str(5),
    route: str(20, { enum: ['local', 'cache', 'semantic_cache', 'knowledge', 'research', 'model', 'none'] }), confidence: { type: 'number', minimum: 0, maximum: 1 },
    verified: { type: 'boolean', description: 'Verdadeiro só quando a resposta foi conferida contra as fontes citadas.' }, direct: { type: 'boolean', description: 'O primeiro trecho responde sozinho.' },
    citations: list(ref('Citation'), 10), command: ref('Command'), model: str(120), learned: bool, notice: str(500), latency_ms: int(), steps: list(str(60), 20), weather: ref('Weather'),
  }, ['id', 'kind', 'text', 'language', 'route', 'confidence', 'verified', 'direct', 'citations', 'learned', 'latency_ms'])),
  WeatherHour: open(obj({ at: str(30), currentC: num, condition: str(60), precipitationMm: num, rainProbabilityPct: num }, ['at'], 'O que a fonte não informa vem nulo.')),
  Weather: open(obj({ version: int(), place: str(120), day: str(10, { enum: ['today', 'tomorrow'] }), sky: str(60), at: str(30), currentC: num, condition: str(60), feelsLikeC: num, minC: num, maxC: num, humidityPct: num, windKmh: num, precipitationMm: num, rainProbabilityPct: num,
    updatedAt: str(30), fetchedAt: str(30), stale: bool, source: str(40), nextHours: list(ref('WeatherHour'), 3) }, ['version', 'place', 'day', 'at', 'minC', 'maxC', 'updatedAt', 'fetchedAt', 'stale', 'source'], 'Estimativa da previsão, não medição. O que a fonte não informa vem nulo.')),
  SearchRequest: obj({ query: str(500, { minLength: 1 }), limit: int({ minimum: 1, maximum: 20 }), topic: str(40), cursor: str(20, { pattern: '^\\d*$' }) }, ['query']),
  SearchResponse: open(obj({ items: list(open(obj({ id: int(), title: str(500), excerpt: str(4000), url: str(2000), source: str(200), license: str(100), topic: str(40), confidence: { type: 'number' }, verified_at: int() }, ['id', 'title', 'excerpt'])), 20), next_cursor: str(20) }, ['items'])),
  FeedbackRequest: obj({ answer_id: str(64, { minLength: 1 }), verdict: str(10, { enum: ['good', 'wrong', 'outdated', 'unsafe', 'unhelpful'], description: 'unhelpful (não foi útil) só é registrado; wrong, outdated e unsafe abrem revisão. Avaliar de novo substitui a avaliação anterior.' }), comment: str(1000),
    question: str(4000, { description: 'A pergunta feita, para a revisão. Só é guardada se não tiver dado pessoal.' }), text: str(20_000, { description: 'O texto avaliado, usado quando a central não o guardou. Mesma regra.' }) }, ['answer_id', 'verdict']),
  RegisterRequest: obj({ platform: str(10, { enum: ['android', 'web', 'windows', 'linux', 'macos'] }), app_version: str(40), name: str(80), invite: str(100), link_code: str(20), id_token: str(4000, { description: 'Login do Firebase de até dez minutos. Entra na conta já vinculada; com convite, cria e vincula.' }), cookie: { type: 'boolean', description: 'Navegador: a credencial vai em cookie HttpOnly e não aparece na resposta.' } }, ['platform']),
  RegisterResponse: open(obj({ device_id: str(64), account_id: str(64), token: str(100) }, ['device_id', 'account_id'])),
  LinkResponse: open(obj({ code: str(20), expires_at: int() }, ['code', 'expires_at'])),
  FirebaseRequest: obj({ id_token: str(4000, { minLength: 20 }) }, ['id_token']),
  Settings: obj({ sync_conversations: bool, sync_operations: { type: 'boolean', description: 'Permite pedir e acompanhar operações entre os aparelhos da conta.' }, share_default: bool, personality: ref('Personality'), allow_training_providers: { type: 'boolean', description: 'Permite provedores gratuitos que podem usar o conteúdo para melhorar os modelos deles.' } }),
  SyncRequest: obj({
    since: int({ minimum: 0 }), limit: int({ minimum: 1, maximum: 500 }),
    changes: list(obj({ collection: str(20, { enum: COLLECTIONS }), id: str(64, { minLength: 1, pattern: '^[\\w-]+$' }), base_rev: int({ minimum: 0 }), deleted: bool, data: { type: 'object', additionalProperties: true } }, ['collection', 'id', 'base_rev']), 100),
  }, ['since']),
  SyncItem: open(obj({ collection: str(20), id: str(64), rev: int(), deleted: bool, data: { type: 'object', additionalProperties: true }, updated_at: int() }, ['collection', 'id', 'rev', 'deleted'])),
  SyncResponse: open(obj({ rev: int(), more: bool, items: list(ref('SyncItem'), 500), conflicts: list(ref('SyncItem'), 100), rejected: list(open(obj({ id: str(64), reason: str(200) }, ['id', 'reason'])), 100) }, ['rev', 'more', 'items', 'conflicts', 'rejected'])),
  TranscribeResponse: open(obj({ text: str(1000), language: str(5), seconds: { type: 'number' }, notice: str(20, { enum: ['no_speech'], description: 'Não havia fala: o texto vem vazio.' }), latency_ms: int() }, ['text', 'language', 'seconds', 'latency_ms'], 'O áudio e o texto não são guardados.')),
  Pack: open(obj({ id: str(64), name: str(40), version: int(), channel: str(10), size: int(), sha256: str(64), license: str(200), notes: str(1000), published_at: int(), path: str(200) }, ['id', 'name', 'version', 'size', 'sha256', 'path'])),
  PackList: open(obj({ part_size: int(), items: list(ref('Pack'), 100) }, ['part_size', 'items'])),
  UpdateResponse: open(obj({ update: ref('Release') })),
  Release: open(obj({ id: str(64), platform: str(10), package: str(200), channel: str(10, { enum: ['stable', 'beta'] }), version_code: int(), version_name: str(40), size: int(), sha256: str(64), cert_sha256: str(64, { description: 'Certificado lido do APK. Vazio: instalador de computador sem assinatura.' }), min_sdk: int(), abis: list(str(20), 10), notes: str(4000), published_at: int(), path: str(200, { description: 'Baixe daqui com a mesma credencial. Aceita Range e If-Range.' }) }, ['id', 'package', 'version_code', 'version_name', 'size', 'sha256', 'path'])),
  OperationRequest: obj({ id: str(64, { minLength: 16, pattern: '^[\\w-]+$', description: 'UUID criado pelo aparelho. Repetir não duplica.' }), title: str(200, { minLength: 1 }), command: obj({ name: str(40), args: { type: 'object', additionalProperties: true } }, ['name', 'args']), target: str(64) }, ['id', 'title', 'command']),
  OperationChange: obj({ state: str(10, { enum: ['claim', 'queued', 'running', 'waiting', 'paused', 'done', 'failed', 'canceled'], description: 'claim: este aparelho vai executar. queued: a pessoa pediu para tentar de novo. canceled: de qualquer aparelho. Os demais são só do executor, com lease.' }), lease: str(64), code: str(60, { pattern: '^[a-z0-9_.-]*$' }), progress: int({ minimum: 0, maximum: 100 }), result: str(1000) }, ['state']),
  Operation: open(obj({ id: str(64), title: str(200), command: ref('OperationCommand'), origin: str(64), target: str(64), executor: str(64), state: str(10, { enum: ['queued', 'running', 'waiting', 'paused', 'done', 'failed', 'canceled', 'expired'] }), code: str(60), progress: int(), result: str(1000), attempts: int(), rev: int(), created_at: int(), updated_at: int(), lease: str(64, { description: 'Só na resposta do claim, e só para quem vai executar.' }), lease_until: int() }, ['id', 'title', 'command', 'origin', 'state', 'attempts', 'rev'])),
  OperationCommand: open(obj({ name: str(40), args: { type: 'object', additionalProperties: true } }, ['name', 'args'])),
  OperationList: open(obj({ rev: int(), more: bool, items: list(ref('Operation'), 100) }, ['rev', 'more', 'items'])),
  DiagnosticReport: obj({
    consent: { type: 'boolean', description: 'A pessoa viu o conteúdo e mandou enviar.' }, app_version: str(40, { pattern: '^[\\w.+-]*$' }), version_code: int({ minimum: 0 }), model: str(60, { pattern: '^[\\w .()+-]*$' }), sdk: int({ minimum: 0 }),
    checks: list(obj({ id: str(60, { pattern: '^[a-z0-9_.-]+$' }), state: str(8, { enum: ['ok', 'warn', 'fail', 'unknown'] }), code: str(60, { pattern: '^[a-z0-9_.-]*$' }), value: int() }, ['id', 'state']), 100),
    events: list(obj({ code: str(60, { pattern: '^[a-z0-9_.-]+$' }), count: int({ minimum: 0 }), last_at: int({ minimum: 0 }) }, ['code', 'count']), 200),
  }, ['consent', 'checks'], 'Só códigos e números. Texto livre não é aceito.'),
  Problem: open(obj({ type: str(100), title: str(300), status: int(), code: str(40), detail: str(1000), retry_after: int(), request_id: str(64) }, ['title', 'status', 'code'])),
  Any: { type: 'object', additionalProperties: true },
  AdminLogin: obj({ token: str(200, { minLength: 1 }), totp: str(6, { pattern: '^\\d{6}$' }) }, ['token', 'totp']),
  AdminGoogle: obj({ id_token: str(4096, { minLength: 1 }) }, ['id_token']),
  AdminConfirm: obj({ totp: str(6, { pattern: '^\\d{6}$' }) }, ['totp']),
  Personality: obj({ style: str(20, { enum: STYLES }), humor: int({ minimum: 0, maximum: 2 }), vocative: str(20, { enum: ['none', 'meu_rei', 'meu_bem', 'minha_rainha', 'princesa', 'senhor', 'senhora', 'amigo', 'amiga', 'chefe', 'campeao', 'campea', 'nome'] }), name: str(32), vocative_consent: { type: 'boolean', description: 'Sem ele, o tratamento e o nome não são guardados.' } }, [], 'Como o TITAN conversa com esta conta. Objeto vazio volta ao padrão.'),
  AdminPersonality: obj({ expected_revision: int({ minimum: 0 }), enabled: bool, default_style: str(20, { enum: STYLES }), max_humor: int({ minimum: 0, maximum: 2 }), allow_vocatives: bool, rollback_to: int({ minimum: 1, description: 'Volta a esta revisão, criando uma nova. Os outros campos não valem.' }) }, ['expected_revision']),
  AdminChannel: obj({ action: str(10, { enum: ['publish', 'result', 'promote', 'restore'] }), revision: int({ minimum: 0, description: 'Em restore, 0 desliga todos os recursos novos do Estável.' }), features: { type: 'array', maxItems: 100, items: str(40) }, ok: bool, note: str(500), expected_stable: int({ minimum: 0 }) }, ['action']),
  AdminPersonalityPreview: obj({ situation: str(40, { minLength: 1 }), style: str(20, { enum: STYLES }), humor: int({ minimum: 0, maximum: 2 }) }, ['situation']),
  AdminFlag: obj({ key: str(60, { pattern: '^[a-z][a-z0-9_.-]*$' }), value: str(500) }, ['key', 'value']),
  AdminKnowledge: obj({ action: str(12, { enum: ['approve', 'reject', 'quarantine', 'edit', 'archive'] }), body: str(8000), reason: str(500) }, ['action']),
  AdminReview: obj({ action: str(5, { enum: ['right', 'wrong', 'fix'] }), text: str(4000) }, ['action']),
  AdminIngest: obj({ items: list(obj({ title: str(500, { minLength: 1 }), body: str(8000, { minLength: 1 }), url: str(2000), source: str(60, { minLength: 1 }), license: str(100, { minLength: 1 }), author: str(300), topic: str(40), language: str(5), published_at: str(30) }, ['title', 'body', 'source', 'license']), 50) }, ['items']),
  AdminRelease: obj({ platform: str(10, { enum: ['android', 'windows', 'linux', 'macos'] }), channel: str(10, { enum: ['stable', 'beta'] }), size: int({ minimum: 1, maximum: 640 * 1024 * 1024 }), sha256: str(64, { pattern: '^[0-9a-f]{64}$' }), notes: str(4000), version_name: str(20, { pattern: '^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$', description: 'Só para computador. No Android, a versão sai do APK.' }), hashes: list(str(64, { pattern: '^[0-9a-f]{64}$' }), 200) }, ['platform', 'channel', 'size', 'sha256']),
  AdminReleaseAction: obj({ action: str(10, { enum: ['publish', 'withdraw', 'discard', 'promote'] }) }, ['action']),
  AdminAccount: obj({ action: str(10, { enum: ['block', 'unblock', 'revoke'] }) }, ['action']),
  AdminPackAction: obj({ action: str(10, { enum: ['withdraw', 'discard'] }) }, ['action']),
  AdminPublisher: obj({ action: str(10, { enum: ['approve', 'revoke'] }), code: str(20), id: str(64) }, ['action']),
  PublisherPair: obj({ name: str(40, { minLength: 1, pattern: '^[\\w À-ÿ.-]+$' }) }, ['name']),
  PublisherAction: obj({ action: str(10, { enum: ['publish', 'discard'] }) }, ['action']),
  PublisherPackAction: obj({ action: str(10, { enum: ['verify', 'publish', 'discard'] }) }, ['action']),
  Build: obj({ platform: str(10, { enum: ['android', 'windows'] }), version_code: int({ minimum: 1, maximum: 999_999_999 }), version_name: str(20, { pattern: '^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$' }), size: int({ minimum: 1, maximum: 250 * 1024 * 1024 }), sha256: str(64, { pattern: '^[0-9a-f]{64}$' }), hashes: list(str(64, { pattern: '^[0-9a-f]{64}$' }), 125), notes: str(4000), proof: str(4096, { minLength: 1, description: 'Declaração do GitHub com a soma deste arquivo. Quem assina confere por conta própria.' }) }, ['platform', 'version_code', 'version_name', 'size', 'sha256', 'hashes', 'proof']),
  PublisherPack: obj({ name: str(40, { pattern: '^[a-z0-9][a-z0-9-]{1,39}$' }), version: int({ minimum: 1, maximum: 999_999_999 }), channel: str(10, { enum: ['stable', 'beta'] }), size: int({ minimum: 1, maximum: 250 * 1024 * 1024 }), sha256: str(64, { pattern: '^[0-9a-f]{64}$' }), license: str(200, { minLength: 1 }), notes: str(1000), hashes: list(str(64, { pattern: '^[0-9a-f]{64}$' }), 125) }, ['name', 'version', 'channel', 'size', 'sha256', 'license', 'hashes']),
  AdminRestore: obj({ ndjson: str(1_400_000, { minLength: 1 }), sha256: str(64) }, ['ndjson']),
};

export const ERRORS: Record<string, number> = {
  invalid_request: 400, unauthorized: 401, forbidden: 403, consent_required: 403, reauth_required: 403, not_found: 404, method_not_allowed: 405, conflict: 409, payload_too_large: 413, unsupported_media: 415,
  rate_limited: 429, quota_exhausted: 429, internal: 500, unavailable: 503,
};
type Op = [method: string, path: string, summary: string, body: string | null, response: string, auth: 'none' | 'device' | 'admin' | 'publisher' | 'github'];
export const OPERATIONS: Op[] = [
  ['get', '/v1/health', 'Estado do serviço e do banco', null, 'Any', 'none'],
  ['get', '/v1/version', 'Versão do serviço e do contrato', null, 'Any', 'none'],
  ['get', '/v1/capabilities', 'O que está implementado e ligado agora', null, 'Any', 'none'],
  ['get', '/v1/config', 'Valores públicos que a página de entrada usa: login do Google e App Check', null, 'Any', 'none'],
  ['get', '/v1/homologation', 'Resultado da prova real feita pela própria central; restrito ao painel administrativo', null, 'Any', 'admin'],
  ['post', '/v1/devices/register', 'Cadastra um aparelho (convite) ou junta a uma conta (código)', 'RegisterRequest', 'RegisterResponse', 'none'],
  ['post', '/v1/devices/link', 'Cria código de 10 minutos para juntar outro aparelho', null, 'LinkResponse', 'device'],
  ['get', '/v1/devices', 'Aparelhos da conta', null, 'Any', 'device'],
  ['delete', '/v1/devices/{id}', 'Retira um aparelho', null, 'Any', 'device'],
  ['post', '/v1/ask', 'Pergunta com resposta completa', 'AskRequest', 'AskResponse', 'device'],
  ['post', '/v1/ask/stream', 'Pergunta com resposta em eventos SSE: status, delta, replace, done, error', 'AskRequest', 'AskResponse', 'device'],
  ['post', '/v1/transcribe', 'Voz em texto, em português: WAV PCM de 16 bits, mono, 16 kHz, até 15 segundos. Nada é guardado', 'Audio', 'TranscribeResponse', 'device'],
  ['get', '/v1/packs', 'Pacotes opcionais do aplicativo (vozes), com tamanho', null, 'PackList', 'device'],
  ['get', '/v1/packs/{name}', 'O arquivo do pacote; aceita Range, If-Range e If-None-Match', null, 'File', 'device'],
  ['get', '/v1/packs/{name}/pieces', 'Soma de cada pedaço do pacote, para conferir e continuar', null, 'Any', 'device'],
  ['post', '/v1/search', 'Pesquisa no conhecimento guardado', 'SearchRequest', 'SearchResponse', 'device'],
  ['post', '/v1/feedback', 'Avalia uma resposta', 'FeedbackRequest', 'Any', 'device'],
  ['post', '/v1/sync', 'Envia e recebe mudanças da memória pessoal', 'SyncRequest', 'SyncResponse', 'device'],
  ['get', '/v1/updates', 'Versão mais nova que serve neste aparelho, ou null', null, 'UpdateResponse', 'device'],
  ['get', '/v1/updates/{id}', 'O arquivo da versão; aceita Range para continuar', null, 'File', 'device'],
  ['get', '/v1/updates/{id}/pieces', 'Soma de cada pedaço da versão, para baixar só o que mudou; versão de teste exige a credencial do aparelho', null, 'Any', 'none'],
  ['get', '/v1/downloads', 'Versões oficiais publicadas (só Stable) e, em last_codes, o maior version_code já usado por pacote', null, 'Any', 'none'],
  ['get', '/v1/downloads/{id}', 'O arquivo oficial, sem conta; aceita Range para continuar', null, 'File', 'none'],
  ['post', '/v1/publisher/pair', 'O computador que assina pede autorização e recebe um código para o dono aprovar', 'PublisherPair', 'Any', 'none'],
  ['get', '/v1/publisher', 'Estado da autorização e compilações que esperam assinatura, cada uma com o pacote (package) que define a chave', null, 'Any', 'publisher'],
  ['get', '/v1/publisher/builds/{id}', 'Um pedaço da compilação, pela soma', null, 'File', 'publisher'],
  ['post', '/v1/publisher/releases', 'Começa o envio de uma versão assinada', 'AdminRelease', 'Any', 'publisher'],
  ['put', '/v1/publisher/releases/{id}', 'Envia um pedaço (?part=0…)', null, 'Any', 'publisher'],
  ['post', '/v1/publisher/releases/{id}', 'Confere o certificado e publica, ou descarta o envio', 'PublisherAction', 'Any', 'publisher'],
  ['post', '/v1/publisher/packs', 'Começa o envio de um pacote de dados (assinador, ou o GitHub Actions do projeto no canal do próprio ramo)', 'PublisherPack', 'Any', 'publisher'],
  ['put', '/v1/publisher/packs/{id}', 'Envia um pedaço do pacote (?part=0…)', null, 'Any', 'publisher'],
  ['post', '/v1/publisher/packs/{id}', 'Confere a soma do arquivo inteiro em etapas (repetir verify até done), publica ou descarta o pacote', 'PublisherPackAction', 'Any', 'publisher'],
  ['post', '/v1/builds', 'Anuncia uma compilação aprovada nos testes (só o GitHub Actions do projeto)', 'Build', 'Any', 'github'],
  ['put', '/v1/builds/{id}', 'Envia um pedaço da compilação; o nome é a soma dele', null, 'Any', 'github'],
  ['get', '/v1/operations', 'Operações da conta que mudaram desde a revisão informada', null, 'OperationList', 'device'],
  ['post', '/v1/operations', 'Registra uma operação para este ou outro aparelho', 'OperationRequest', 'Operation', 'device'],
  ['post', '/v1/operations/{id}', 'Pega, atualiza, conclui, cancela ou tenta de novo', 'OperationChange', 'Operation', 'device'],
  ['post', '/v1/diagnostics', 'Envia o relatório técnico que a pessoa autorizou', 'DiagnosticReport', 'Any', 'device'],
  ['get', '/v1/models', 'Modelos disponíveis', null, 'Any', 'device'],
  ['get', '/v1/knowledge/status', 'Tamanho e estado do conhecimento coletivo', null, 'Any', 'device'],
  ['get', '/v1/account', 'Conta e consentimentos', null, 'Any', 'device'],
  ['patch', '/v1/account', 'Muda consentimentos', 'Settings', 'Any', 'device'],
  ['get', '/v1/account/export', 'Exporta todos os dados pessoais', null, 'Any', 'device'],
  ['delete', '/v1/account', 'Apaga a conta e todos os dados pessoais', null, 'Any', 'device'],
  ['post', '/v1/account/firebase', 'Vincula a conta a um login do Firebase', 'FirebaseRequest', 'Any', 'device'],
  ['post', '/admin/v1/login', 'Entrada de emergência do painel (segredo + código), fechada por padrão', 'AdminLogin', 'Any', 'none'],
  ['post', '/admin/v1/google', 'Entra no painel com a conta Google autorizada', 'AdminGoogle', 'Any', 'none'],
  ['post', '/admin/v1/logout', 'Encerra a sessão do painel', null, 'Any', 'admin'],
  ['post', '/admin/v1/confirm', 'Repete o código de 6 dígitos para liberar ações sensíveis por cinco minutos', 'AdminConfirm', 'Any', 'admin'],
  ['delete', '/admin/v1/sessions', 'Encerra todas as sessões do painel', null, 'Any', 'admin'],
  ['get', '/admin/v1/overview', 'Indicadores, cotas, provedores, agentes, incidentes', null, 'Any', 'admin'],
  ['get', '/admin/v1/window', 'Pedidos, erros e tempos de uma janela: 15m, 1h, 24h ou 7d. O que não foi medido vem nulo', null, 'Any', 'admin'],
  ['get', '/admin/v1/voice', 'Somas da transcrição, pacotes de voz e papéis da central', null, 'Any', 'admin'],
  ['get', '/admin/v1/live', 'O que a central está fazendo agora: componentes, trajetos reais sem conteúdo, totais e alertas de cota', null, 'Any', 'admin'],
  ['get', '/admin/v1/live/{id}', 'Um componente: estado, cota, histórico de 14 dias e últimos trajetos', null, 'Any', 'admin'],
  ['get', '/admin/v1/accounts', 'Contas, sem nome nem e-mail', null, 'Any', 'admin'],
  ['post', '/admin/v1/accounts/{id}', 'Bloqueia, desbloqueia ou desconecta os aparelhos de uma conta', 'AdminAccount', 'Any', 'admin'],
  ['get', '/admin/v1/knowledge', 'Lista o conhecimento por estado', null, 'Any', 'admin'],
  ['post', '/admin/v1/knowledge', 'Inclui conhecimento com fonte e licença', 'AdminIngest', 'Any', 'admin'],
  ['get', '/admin/v1/knowledge/{id}', 'Item e histórico', null, 'Any', 'admin'],
  ['post', '/admin/v1/knowledge/{id}', 'Aprova, rejeita, corrige, isola ou arquiva', 'AdminKnowledge', 'Any', 'admin'],
  ['get', '/admin/v1/reviews', 'Respostas contestadas que esperam uma pessoa', null, 'Any', 'admin'],
  ['post', '/admin/v1/reviews/{id}', 'Confirma, descarta ou corrige uma resposta contestada', 'AdminReview', 'Any', 'admin'],
  ['post', '/admin/v1/flags', 'Liga e desliga provedores, limites e funções', 'AdminFlag', 'Any', 'admin'],
  ['get', '/admin/v1/audit', 'Registro de alterações', null, 'Any', 'admin'],
  ['get', '/admin/v1/export', 'Exporta o conhecimento em NDJSON, por páginas', null, 'Any', 'admin'],
  ['post', '/admin/v1/restore', 'Restaura páginas exportadas; repetir não duplica', 'AdminRestore', 'Any', 'admin'],
  ['get', '/admin/v1/diagnostics', 'Estado de cada integração', null, 'Any', 'admin'],
  ['post', '/admin/v1/diagnostics/{id}', 'Testa uma integração com uma chamada mínima (10 por dia)', null, 'Any', 'admin'],
  ['get', '/admin/v1/releases', 'Versões do aplicativo', null, 'Any', 'admin'],
  ['post', '/admin/v1/releases', 'Começa o envio de uma versão', 'AdminRelease', 'Any', 'admin'],
  ['get', '/admin/v1/releases/{id}', 'Baixa o arquivo publicado, para conferir a entrega', null, 'File', 'admin'],
  ['put', '/admin/v1/releases/{id}', 'Envia um pedaço do arquivo (?part=0…)', null, 'Any', 'admin'],
  ['post', '/admin/v1/releases/{id}', 'Confere e publica, retira ou descarta', 'AdminReleaseAction', 'Any', 'admin'],
  ['get', '/admin/v1/channels', 'Canais Beta e Estável, revisões, conta de teste e erros relatados', null, 'Any', 'admin'],
  ['post', '/admin/v1/channels', 'Publica no Beta, registra o teste, promove ou restaura o Estável', 'AdminChannel', 'Any', 'admin'],
  ['get', '/admin/v1/personality', 'Personalidade em vigor, estilos e revisões', null, 'Any', 'admin'],
  ['post', '/admin/v1/personality', 'Muda a personalidade ou volta a uma revisão', 'AdminPersonality', 'Any', 'admin'],
  ['post', '/admin/v1/personality/preview', 'Mostra a regra de uma situação, sem chamar IA', 'AdminPersonalityPreview', 'Any', 'admin'],
  ['get', '/admin/v1/packs', 'Pacotes de dados e leituras de hoje', null, 'Any', 'admin'],
  ['post', '/admin/v1/packs/{id}', 'Retira ou apaga um pacote', 'AdminPackAction', 'Any', 'admin'],
  ['get', '/admin/v1/publishers', 'Computadores autorizados a assinar', null, 'Any', 'admin'],
  ['post', '/admin/v1/publishers', 'Autoriza pelo código ou retira um assinador', 'AdminPublisher', 'Any', 'admin'],
  ['get', '/admin/v1/reports', 'Relatórios de diagnóstico enviados', null, 'Any', 'admin'],
  ['post', '/admin/v1/maintenance', 'Roda a manutenção agora', null, 'Any', 'admin'],
];

const QUERY: Record<string, Array<[string, Schema]>> = {
  '/v1/updates': [['platform', str(10, { enum: ['android', 'windows', 'linux', 'macos'] })], ['package', str(200)], ['channel', str(10, { enum: ['stable', 'beta'] })], ['version_code', int()], ['sdk', int()], ['abi', str(100, { description: 'Separados por vírgula, na ordem de preferência.' })]],
  ...Object.fromEntries(['/v1/packs', '/v1/packs/{name}', '/v1/packs/{name}/pieces'].map((p) => [p, [['channel', str(10, { enum: ['stable', 'beta'] })], ...(p === '/v1/packs' ? [] : [['sha256', str(64, { pattern: '^[0-9a-f]{64}$', description: 'Exatamente este arquivo.' })]])] as Array<[string, Schema]>])), '/v1/publisher/packs/{id}': [['part', int({ minimum: 0 })]],
  '/v1/operations': [['since', int({ minimum: 0 })]], '/admin/v1/live': [['after', int({ minimum: 0 })]], '/admin/v1/window': [['span', str(3, { enum: ['15m', '1h', '24h', '7d'] })]], '/admin/v1/accounts': [['cursor', str(64)], ['q', str(64, { description: 'Parte do código da conta.' })], ['platform', str(10, { enum: ['android', 'windows', 'linux', 'macos', 'web'] })], ['state', str(10, { enum: ['blocked', 'open', 'idle'] })]], '/admin/v1/releases/{id}': [['part', int({ minimum: 0 })]], '/v1/publisher/releases/{id}': [['part', int({ minimum: 0 })]], '/v1/publisher': [['platform', str(10)]],
};
const problem = { description: 'Erro padronizado', content: { 'application/problem+json': { schema: ref('Problem') } } };
export const openapi = {
  openapi: '3.1.0', info: { title: 'ELONEXT NEXUS', version: '1.0.0', description: 'API da central de inteligência. Horários em segundos Unix. Clientes ignoram campos desconhecidos.' },
  paths: OPERATIONS.reduce<Record<string, Record<string, unknown>>>((p, [method, path, summary, body, response, auth]) => {
    const query = QUERY[path] ?? [], params: unknown[] = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
    for (const [name, schema] of query) params.push({ name, in: 'query', required: false, schema });
    if (['/v1/ask', '/v1/sync', '/v1/feedback'].includes(path)) params.push({ name: 'Idempotency-Key', in: 'header', required: false, schema: str(64), description: 'Repetir com a mesma chave devolve a mesma resposta por 24 h.' });
    if (path === '/v1/transcribe') params.push({ name: 'x-elonext-voice-consent', in: 'header', required: true, schema: str(1, { enum: ['1'] }), description: 'A pessoa autorizou o envio da voz. Sem ele: 403 consent_required.' }, { name: 'x-nexus-names', in: 'header', required: false, schema: str(2000), description: 'Até 10 nomes que podem ser ditos, separados por vírgula e codificados com percent-encoding. Só ajudam a grafia.' });
    (p[path] ??= {})[method] = {
      summary, ...(params.length ? { parameters: params } : {}), security: auth === 'none' ? [] : auth === 'publisher' || auth === 'github' ? [{ [auth]: [] }] : auth === 'admin' ? [{ admin: [] }] : [{ device: [] }, { cookie: [] }],
      ...(body ? { requestBody: { required: true, content: body === 'Audio' ? Object.fromEntries(['audio/wav', 'audio/L16;rate=16000'].map((t) => [t, { schema: { type: 'string', format: 'binary' } }])) : { 'application/json': { schema: ref(body) } } } } : {}),
      responses: { 200: { description: 'OK', content: response === 'File' ? { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } : { [path.endsWith('/stream') ? 'text/event-stream' : 'application/json']: { schema: ref(response) } } }, default: problem },
    };
    return p;
  }, {}),
  components: { schemas, securitySchemes: { device: { type: 'http', scheme: 'bearer' }, cookie: { type: 'apiKey', in: 'cookie', name: '__Host-nexus' }, admin: { type: 'apiKey', in: 'cookie', name: '__Host-nexus-admin' }, publisher: { type: 'http', scheme: 'bearer' }, github: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
};

/** Validador do subconjunto de JSON Schema usado acima. Devolve os problemas, com o caminho do campo. */
export function validate(name: string, value: unknown): string[] {
  const out: string[] = [];
  const visit = (s: Schema, v: unknown, at: string): void => {
    if (out.length > 5) return;
    if (s.$ref) return visit(schemas[s.$ref.slice(s.$ref.lastIndexOf('/') + 1)]!, v, at);
    const type = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
    if (s.type && !(s.type === type || s.type === 'integer' && Number.isSafeInteger(v) || s.type === 'number' && Number.isFinite(v))) { out.push(`${at || 'corpo'}: esperado ${s.type}`); return; }
    if (s.enum && !s.enum.includes(v as string)) out.push(`${at}: valor não permitido`);
    if (typeof v === 'string') {
      if (s.minLength !== undefined && v.trim().length < s.minLength) out.push(`${at}: vazio`);
      if (s.maxLength !== undefined && v.length > s.maxLength) out.push(`${at}: maior que ${s.maxLength} caracteres`);
      if (s.pattern && !new RegExp(s.pattern).test(v)) out.push(`${at}: formato inválido`);
    } else if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum || s.maximum !== undefined && v > s.maximum) out.push(`${at}: fora do intervalo`);
    } else if (Array.isArray(v)) {
      if (s.maxItems !== undefined && v.length > s.maxItems) { out.push(`${at}: mais de ${s.maxItems} itens`); return; }
      if (s.items) v.forEach((x, i) => visit(s.items!, x, `${at}[${i}]`));
    } else if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>, p = at ? at + '.' : '';
      for (const r of s.required ?? []) if (o[r] === undefined) out.push(`${p}${r}: obrigatório`);
      for (const [k, x] of Object.entries(o)) {
        const c = s.properties && Object.hasOwn(s.properties, k) ? s.properties[k] : undefined;
        if (c) { if (x !== undefined) visit(c, x, p + k); } else if (s.additionalProperties === false) out.push(`${p}${k.slice(0, 40)}: campo desconhecido`);
      }
    }
  };
  visit(schemas[name]!, value, '');
  return out;
}
