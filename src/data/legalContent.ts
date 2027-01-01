// Conteúdo dos Termos de Uso e Política de Privacidade — usado tanto no
// modal do fluxo de cadastro (TermsModal.vue) quanto nas páginas públicas
// standalone (/terms, /privacy — precisam de URL real, sem login, pra poder
// ser referenciadas fora do app: BotFather/setprivacypolicyurl, lojas de
// app, etc). Texto único aqui pra não duplicar/dessincronizar entre os dois
// lugares.

export const LEGAL_LAST_UPDATED = '31 de dezembro de 2026';
/** Mesma data em ISO: trocar as duas juntas mostra o aviso de mudança no Início. */
export const LEGAL_VERSION = '2026-12-31';

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const TERMS_SECTIONS: LegalSection[] = [
  {
    title: '1. Aceitação dos termos',
    paragraphs: [
      'Ao criar uma conta ou usar o Domus (aplicativo web e, aplicativo Android e integrações como Telegram, Google Agenda e servidor MCP), você concorda com estes Termos de Uso e com a Política de Privacidade. Se você não concorda com algum ponto, não deve usar o serviço.',
    ],
  },
  {
    title: '2. O que é o Domus',
    paragraphs: [
      'Domus é uma ferramenta de gestão financeira e doméstica pessoal/familiar: controle de contas, cartões, transações, orçamentos, assinaturas, agenda, estoque de casa, compras, receitas e um assistente conversacional (Cato) que ajuda a consultar e registrar essas informações, inclusive por canais externos como Telegram quando você vincula sua conta.',
      'O Domus é fornecido "como está". Não somos um banco, instituição financeira, corretora ou consultoria de investimentos — não custodiamos dinheiro nem executamos operações financeiras reais em seu nome.',
    ],
  },
  {
    title: '3. Sua conta',
    paragraphs: [
      'Você é responsável por manter a confidencialidade da sua senha e por qualquer atividade feita a partir da sua conta. Avise-nos imediatamente se suspeitar de uso não autorizado.',
      'Você pode compartilhar um "espaço" (workspace) do Domus com outras pessoas (ex: membros da mesma casa). Cada membro convidado tem acesso aos dados desse espaço de acordo com o papel atribuído (owner/admin/membro/visualizador).',
    ],
  },
  {
    title: '4. Uso aceitável',
    paragraphs: [
      'Você concorda em não usar o Domus para fins ilegais, para inserir dados de terceiros sem autorização, para tentar acessar dados de outros usuários/espaços sem permissão, ou para sobrecarregar/atacar a infraestrutura do serviço.',
    ],
  },
  {
    title: '5. Integrações e assistente de IA (Cato)',
    paragraphs: [
      'Funcionalidades de IA (Cato, categorização automática, sugestões, insights) dependem de provedores externos de modelos de linguagem (via OpenRouter), acessados com uma chave de API que você mesmo cadastra e controla — o custo dessas chamadas é seu.',
      'Respostas geradas por IA podem conter erros. Você é responsável por conferir qualquer informação financeira antes de tomar decisões com base nela.',
      'Se você vincular um canal externo (ex: Telegram) ao seu espaço, mensagens trocadas por esse canal são processadas do mesmo jeito que uma conversa no app — o vínculo pode ser desfeito a qualquer momento nas configurações.',
      'Se você conectar o Google Agenda, o Domus mostra no seu espaço os eventos das agendas que você escolher. Criar, editar e apagar eventos no Google só acontece nas agendas em que você ligar "Permitir edição", e a mudança vale também no Google. Ao conectar, você declara que pode compartilhar esses eventos com os membros do espaço. Dá para desconectar a qualquer momento no Domus ou na sua Conta do Google.',
      'Se você conectar um app externo pelo servidor MCP (ex: Claude, n8n), ele passa a acessar os dados do espaço em seu nome, com a permissão que você escolher. O uso que esse app faz dos dados segue os termos dele.',
      'O cadastro de código de barras (OpenFoodFacts) depende da disponibilidade e correção dos dados fornecidos por esse terceiro — não garantimos exatidão total.',
    ],
  },
  {
    title: '6. Propriedade intelectual',
    paragraphs: [
      'O código, design e marca do Domus pertencem aos seus criadores. Os dados que você insere (transações, itens de estoque, notas etc.) continuam sendo seus — você pode excluí-los ou solicitar uma cópia a qualquer momento.',
    ],
  },
  {
    title: '7. Limitação de responsabilidade',
    paragraphs: [
      'Na máxima extensão permitida por lei, o Domus não se responsabiliza por perdas financeiras, decisões tomadas com base em dados ou respostas de IA do serviço, indisponibilidade temporária, ou por falhas de provedores terceiros (banco de dados, IA, Google, Telegram).',
    ],
  },
  {
    title: '8. Cancelamento',
    paragraphs: [
      'Você pode parar de usar o serviço e solicitar a exclusão da sua conta e dos seus dados a qualquer momento pelo e-mail suporte-domus@googlegroups.com. Podemos suspender contas que violem estes termos.',
    ],
  },
  {
    title: '9. Alterações nestes termos',
    paragraphs: [
      'Podemos atualizar estes termos eventualmente. Mudanças relevantes serão comunicadas dentro do próprio app. O uso continuado após uma atualização significa que você concorda com os novos termos.',
    ],
  },
  {
    title: '10. Lei aplicável',
    paragraphs: [
      'Estes termos são regidos pelas leis do Brasil.',
    ],
  },
];

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: '1. Quais dados coletamos',
    paragraphs: [
      'Dados de cadastro: nome, e-mail e senha (armazenada de forma criptografada pelo provedor de autenticação, nunca em texto puro). Se você entrar com o Google, recebemos nome, e-mail e foto do perfil.',
      'Dados financeiros que você insere: contas, cartões, transações, orçamentos, assinaturas, categorias, tags, comprovantes anexados e, se você informar, dados bancários e chaves Pix das contas.',
      'Dados de estoque doméstico que você insere: itens, marcas, localizações, lotes, fotos de produtos, listas de compras e receitas.',
      'Eventos de agenda que você cria no Domus e, se você conectar, dados do Google Agenda (detalhados na seção 4).',
      'No aplicativo Android, se você autorizar a leitura de notificações: o texto das que trazem valor em reais, para sugerir lançamentos. As já conferidas são apagadas após 90 dias.',
      'Conversas com o assistente Cato (texto, fotos e áudios enviados), incluindo, se você optar por vincular, mensagens trocadas via Telegram.',
      'Dados técnicos básicos de uso (logs de acesso, erros) para manutenção e segurança do serviço.',
    ],
  },
  {
    title: '2. Para que usamos seus dados',
    paragraphs: [
      'Para operar o serviço: mostrar seus saldos, gerar relatórios, calcular orçamentos, gerenciar sua agenda e seu estoque, enviar os avisos que você ativar, responder pelo Cato.',
      'Para segurança: detectar acesso indevido, prevenir abuso.',
      'Não vendemos seus dados pessoais ou financeiros a terceiros.',
    ],
  },
  {
    title: '3. Com quem seus dados são compartilhados',
    paragraphs: [
      'Infraestrutura (Supabase): banco de dados, autenticação e armazenamento de arquivos (fotos de itens/recibos) rodam sobre a Supabase.',
      'Rede e e-mail (Cloudflare e Resend): a Cloudflare intermedeia o tráfego dos nossos endereços e o recebimento de e-mails de códigos de streaming; a Resend envia os e-mails da conta, como confirmação e troca de senha.',
      'Google: login com a Conta do Google e Google Agenda, se você usar, e entrega das notificações no Android (Firebase). No navegador, as notificações passam pelo serviço de push do próprio navegador.',
      'IA (OpenRouter ou, nos espaços em que essa opção está liberada, um roteador próprio, e o modelo escolhido): quando o espaço tem uma chave de IA, o conteúdo da sua pergunta e o contexto necessário pra responder (financeiro, da casa e da agenda) são enviados ao provedor de modelo escolhido. Esse envio só acontece se a chave foi configurada — sem ela, os recursos de IA ficam desativados.',
      'OpenFoodFacts, ao buscar informações de um produto pelo código de barras (EAN) no módulo de Estoque — só o código consultado é enviado, nenhum dado pessoal seu.',
      'Telegram, se você vincular um chat: o identificador do chat fica associado ao seu espaço pra permitir a conversa com o Cato por esse canal, e as mensagens e os avisos enviados por ele passam pelo Telegram.',
      'Apps que você conectar pelo servidor MCP (ex: Claude, n8n): acessam os dados do espaço em seu nome, inclusive a agenda, até você remover o acesso em Integrações.',
      'Gravatar: para mostrar a foto do perfil, enviamos um código gerado a partir do seu e-mail, não o e-mail em si.',
      'Podemos divulgar dados se exigido por lei ou ordem judicial.',
    ],
  },
  {
    title: '4. Dados do Google Agenda',
    paragraphs: [
      'Conectar o Google Agenda é opcional e separado do login. Ao conectar, pedimos permissão para ver a lista das suas agendas e para ver e editar eventos, além do e-mail da conta, usado para identificar a conexão.',
      'O que acessamos: nome, cor e nível de acesso das agendas; e, das agendas ativas, título, data, horário, local, descrição e repetição dos eventos, de 30 dias atrás até 180 dias à frente.',
      'Para que usamos: mostrar os eventos no calendário do Domus junto das suas finanças, enviar os lembretes que você configurar, responder perguntas sobre a agenda pelo Cato e criar, editar ou apagar eventos a seu pedido, só nas agendas em que a edição foi permitida.',
      'Como guardamos: uma cópia desses eventos fica no nosso banco de dados e é sincronizada automaticamente, cerca de a cada 15 minutos, mesmo com o app fechado. A credencial de acesso fica criptografada. Lembretes e custos ligados a um evento ficam só no Domus.',
      'Quem vê: os membros do espaço em que você conectou a conta veem os eventos das agendas ativas. Se a edição estiver permitida, outros membros também podem alterar esses eventos. Os membros também podem escolher quais agendas da conta aparecem e se podem ser editadas; desconectar a conta cabe a quem conectou ou a um administrador.',
      'IA: se o espaço tiver uma chave de IA configurada, os eventos dos próximos dias e os que você consultar são enviados pela OpenRouter ao provedor do modelo quando alguém do espaço conversa com o Cato, apenas para responder a essa conversa. Pedimos à OpenRouter só provedores que não guardam nem treinam modelos com esses dados. Com o Google Agenda conectado, o Cato não usa nenhum outro roteador. Se não quiser esse envio, não ative a agenda ou não conecte a conta.',
      'O que não fazemos: não vendemos dados do Google, não os usamos para publicidade nem para avaliação de crédito, e não os usamos para desenvolver, melhorar ou treinar modelos de IA ou aprendizado de máquina. Ninguém da equipe lê esses dados, exceto com a sua autorização, por segurança ou por exigência legal.',
      'O uso e a transferência, pelo Domus, de informações recebidas das APIs do Google seguem a Política de Dados do Usuário dos Serviços de API do Google, incluindo os requisitos de Uso Limitado. (Domus\' use and transfer of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.) Texto da política: https://developers.google.com/terms/api-services-user-data-policy',
      'Como sair: em Calendário › Gerenciar agendas e Google, use Desconectar. O Domus pede ao Google para revogar o acesso e apaga a credencial, as agendas e os eventos copiados; nada muda no seu Google Agenda. Você também pode remover o acesso em https://myaccount.google.com/permissions — nesse caso a sincronização para, e a cópia sai quando você desconectar no Domus.',
    ],
  },
  {
    title: '5. Compartilhamento dentro de um espaço (workspace)',
    paragraphs: [
      'Dados financeiros, de agenda e de estoque de um espaço compartilhado ficam visíveis a todos os membros desse espaço, de acordo com o papel de cada um. Isso é intencional (é o propósito de um espaço compartilhado entre pessoas da mesma casa) — não convide alguém pro seu espaço sem entender essa implicação.',
    ],
  },
  {
    title: '6. Retenção e exclusão',
    paragraphs: [
      'Seus dados ficam armazenados enquanto sua conta existir. Você pode solicitar exclusão total da conta e dos dados associados a qualquer momento, pelo e-mail suporte-domus@googlegroups.com — nesse caso removemos as informações pessoais identificáveis, ressalvado o que a lei exigir manter por período determinado.',
    ],
  },
  {
    title: '7. Seus direitos (LGPD)',
    paragraphs: [
      'Você pode solicitar a qualquer momento: confirmação de quais dados temos sobre você, correção de dados incompletos/incorretos, exclusão dos seus dados, portabilidade (exportação), e revogação de consentimento (ex: desligar a chave de IA, desvincular o Telegram, desconectar o Google Agenda).',
    ],
  },
  {
    title: '8. Segurança',
    paragraphs: [
      'Usamos controle de acesso por linha (RLS) no banco de dados, senhas/tokens/chaves sensíveis armazenados criptografados (Vault), e conexões criptografadas (HTTPS/TLS) em todo o tráfego.',
    ],
  },
  {
    title: '9. Cookies e armazenamento local',
    paragraphs: [
      'Usamos armazenamento local do navegador (localStorage/sessionStorage) essencialmente pra manter sua sessão logada e preferências de interface — não usamos cookies de rastreamento publicitário.',
    ],
  },
  {
    title: '10. Alterações nesta política',
    paragraphs: [
      'Podemos atualizar esta política eventualmente. Mudanças relevantes serão comunicadas dentro do próprio app.',
    ],
  },
  {
    title: '11. Contato',
    paragraphs: [
      'Dúvidas sobre privacidade ou para exercer seus direitos: escreva para suporte-domus@googlegroups.com.',
    ],
  },
];
